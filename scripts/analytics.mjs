import { resolve } from "node:path";
import { rebuild } from "../framework/reporting/report.mjs";
rebuild(resolve(process.env.VIBIUM_REPORT_ROOT || "reports"));
