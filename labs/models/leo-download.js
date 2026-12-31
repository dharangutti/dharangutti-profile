import { forecast } from "../core/path-forecast.js";

export const version = "1.0.0";
export const run = (input) => forecast("download", "Mean UDP download rate", "Mbps", input);
