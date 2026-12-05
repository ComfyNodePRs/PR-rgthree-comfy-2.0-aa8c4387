import { app } from "../../scripts/app.js";
import { CONFIGURABLE, ConfigType } from "./config.js";
import { SERVICE as CONFIG_SERVICE } from "./services/config_service.js";
const SETTING_PREFIX = "rgthree.";
const SECTION_CATEGORY = {
    features: ["rgthree", "Features"],
    menus: ["rgthree", "Menus"],
    groups: ["rgthree", "Groups"],
    power_lora_loader: ["rgthree", "Power Lora Loader"],
    advanced: ["rgthree", "Advanced"],
};
function toSettingId(configKey) {
    return SETTING_PREFIX + configKey.replace(/[^\w.]+/g, "_");
}
function toOptions(schema) {
    const opts = schema.options;
    if (!(opts === null || opts === void 0 ? void 0 : opts.length))
        return undefined;
    return opts.map((o) => {
        if (o && typeof o === "object" && "value" in o) {
            return o.value;
        }
        return o;
    });
}
function registerSchema(schema, category) {
    var _a;
    const id = toSettingId(schema.key);
    const current = CONFIG_SERVICE.getConfigValue(schema.key);
    const options = toOptions(schema);
    let type = "text";
    let defaultValue = current;
    if (schema.type === ConfigType.BOOLEAN) {
        type = "boolean";
        if (typeof defaultValue !== "boolean")
            defaultValue = false;
    }
    else if (schema.type === ConfigType.NUMBER) {
        type = "number";
        if (typeof defaultValue !== "number")
            defaultValue = Number(defaultValue) || 0;
    }
    else if (schema.type === ConfigType.ARRAY) {
        type = "text";
        if (Array.isArray(defaultValue))
            defaultValue = defaultValue.join(",");
        if (typeof defaultValue !== "string")
            defaultValue = "";
    }
    else if (options === null || options === void 0 ? void 0 : options.length) {
        type = "combo";
    }
    else {
        type = "text";
        if (defaultValue == null)
            defaultValue = "";
    }
    try {
        app.ui.settings.addSetting({
            id,
            name: schema.label,
            type,
            defaultValue,
            options,
            category: [...category, id],
            tooltip: schema.description,
            onChange: (value) => {
                var _a;
                const next = schema.type === ConfigType.ARRAY && typeof value === "string"
                    ? value.split(",").map((v) => v.trim()).filter(Boolean)
                    : value;
                CONFIG_SERVICE.setConfigValues({ [schema.key]: next });
                (_a = schema.onSave) === null || _a === void 0 ? void 0 : _a.call(schema, next);
            },
        });
    }
    catch (e) {
        console.error(`[rgthree] failed to register setting ${id}`, e);
    }
    for (const sub of (_a = schema.subconfig) !== null && _a !== void 0 ? _a : []) {
        registerSchema(sub, category);
    }
}
let registered = false;
export function registerRgthreeSettings() {
    var _a;
    if (registered)
        return;
    registered = true;
    for (const [section, schemas] of Object.entries(CONFIGURABLE)) {
        const category = (_a = SECTION_CATEGORY[section]) !== null && _a !== void 0 ? _a : ["rgthree", section];
        for (const schema of schemas) {
            registerSchema(schema, category);
        }
    }
}
