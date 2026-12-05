import {app} from "scripts/app.js";
import {CONFIGURABLE, ConfigType, ConfigInputType} from "./config.js";
import type {ConfigurationSchema} from "./config.js";
import {SERVICE as CONFIG_SERVICE} from "./services/config_service.js";

/**
 * Registers every rgthree setting into ComfyUI's own settings panel.
 *
 * Previously these lived in a self-drawn dialog (`RgthreeConfigDialog`), which
 * meant a separate window, separate styling, and duplicate state handling. The
 * native panel already handles rendering, persistence, search and categories, so
 * the options are registered there instead.
 *
 * NOTE: this module must not import `rgthree.ts` — that file imports this one to
 * run registration, and a cycle here breaks module initialisation.
 */

const SETTING_PREFIX = "rgthree.";

/** Maps a config-group name onto the category path shown in ComfyUI's panel. */
const SECTION_CATEGORY: {[key: string]: string[]} = {
  features: ["rgthree", "Features"],
  menus: ["rgthree", "Menus"],
  groups: ["rgthree", "Groups"],
  power_lora_loader: ["rgthree", "Power Lora Loader"],
  advanced: ["rgthree", "Advanced"],
};

/** Turns an rgthree config key into a stable, namespaced setting id. */
function toSettingId(configKey: string) {
  return SETTING_PREFIX + configKey.replace(/[^\w.]+/g, "_");
}

function toOptions(schema: ConfigurationSchema) {
  const opts = schema.options;
  if (!opts?.length) return undefined;
  return opts.map((o) => {
    if (o && typeof o === "object" && "value" in (o as any)) {
      return (o as any).value;
    }
    return o;
  });
}

/** Registers one schema entry (and its subconfig) with the native settings store. */
function registerSchema(schema: ConfigurationSchema, category: string[]) {
  const id = toSettingId(schema.key);
  const current = CONFIG_SERVICE.getConfigValue(schema.key);
  const options = toOptions(schema);

  let type: "boolean" | "number" | "text" | "combo" = "text";
  let defaultValue: any = current;
  if (schema.type === ConfigType.BOOLEAN) {
    type = "boolean";
    if (typeof defaultValue !== "boolean") defaultValue = false;
  } else if (schema.type === ConfigType.NUMBER) {
    type = "number";
    if (typeof defaultValue !== "number") defaultValue = Number(defaultValue) || 0;
  } else if (schema.type === ConfigType.ARRAY) {
    // ComfyUI has no multi-select control; a comma separated text field keeps the
    // stored value a string, which is what the config readers expect.
    type = "text";
    if (Array.isArray(defaultValue)) defaultValue = defaultValue.join(",");
    if (typeof defaultValue !== "string") defaultValue = "";
  } else if (options?.length) {
    type = "combo";
  } else {
    type = "text";
    if (defaultValue == null) defaultValue = "";
  }

  try {
    app.ui.settings.addSetting({
      id,
      name: schema.label,
      type,
      defaultValue,
      options,
      // The tree is built from this path, and a node keeps only ONE item per path.
      // Ending the path with the setting's own id gives every option its own leaf,
      // otherwise all options in a section collapse into a single visible row.
      category: [...category, id],
      tooltip: schema.description,
      onChange: (value: any) => {
        // Array configs are stored comma separated; split them back on write.
        const next =
          schema.type === ConfigType.ARRAY && typeof value === "string"
            ? value.split(",").map((v) => v.trim()).filter(Boolean)
            : value;
        CONFIG_SERVICE.setConfigValues({[schema.key]: next});
        schema.onSave?.(next as any);
      },
    } as any);
  } catch (e) {
    console.error(`[rgthree] failed to register setting ${id}`, e);
  }

  for (const sub of schema.subconfig ?? []) {
    registerSchema(sub, category);
  }
}

let registered = false;

/** Pushes every configurable section into ComfyUI's settings panel. */
export function registerRgthreeSettings() {
  if (registered) return;
  registered = true;
  for (const [section, schemas] of Object.entries(CONFIGURABLE)) {
    const category = SECTION_CATEGORY[section] ?? ["rgthree", section];
    for (const schema of schemas) {
      registerSchema(schema, category);
    }
  }
}
