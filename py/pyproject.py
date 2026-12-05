import os
import re
import json

from .utils import set_dict_value

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_FILE_PY_PROJECT = os.path.join(_THIS_DIR, '..', 'pyproject.toml')


def read_pyproject():
  """Reads the pyproject.toml file"""
  data = {}
  last_key = ''
  lines = []
  # I'd like to use tomllib/tomli, but I'd much rather not introduce dependencies since I've yet to
  # need to and not everyone may have 3.11. We've got a controlled config file anyway.
  with open(_FILE_PY_PROJECT, "r", encoding='utf-8') as f:
    lines = f.readlines()
  for line in lines:
    line = line.strip()
    if re.match(r'\[([^\]]+)\]$', line):
      last_key = line[1:-1]
      set_dict_value(data, last_key, data[last_key] if last_key in data else {})
      continue
    value_matches = re.match(r'^([^\s\=]+)\s*=\s*(.*)$', line)
    if value_matches:
      try:
        set_dict_value(data, f'{last_key}.{value_matches[1]}', json.loads(value_matches[2]))
      except json.decoder.JSONDecodeError:
        # We don't handle multiline arrays or curly brackets; that's ok, we know the file.
        pass

  return data


_DATA = read_pyproject()

# We would want these to fail if they don't exist, so assume they do.
VERSION: str = _DATA['project']['version']
NAME: str = _DATA['project']['name']

# `Icon` is only used by the Comfy Registry listing page. It is optional here:
# the plugin itself never loads a remote icon, so a blank value is accepted.
LOGO_URL: str = (_DATA['tool']['comfy'].get('Icon') or '').strip()

LOGO_SVG = None


def _local_logo_svg():
  """The logo bundled with this repository."""
  import os
  try:
    path = os.path.join(_THIS_DIR, '..', 'web', 'common', 'media', 'rgthree.svg')
    with open(path, 'r', encoding='utf-8') as f:
      return f.read()
  except Exception:
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"></svg>'


async def get_logo_svg():
  """Returns the bundled logo markup.

  Only the local file is used. Fetching a remote icon on every cold start made
  startup depend on network reachability, which is unreliable in some regions
  and provided no benefit since the markup is versioned with the code.
  """
  global LOGO_SVG
  if LOGO_SVG is not None:
    return LOGO_SVG
  LOGO_SVG = _local_logo_svg()
  return LOGO_SVG
