// The app version comes from the Python app's own app/__init__.py, so it stays in step.
import versionSource from "../../app/__init__.py";

export const APP_VERSION = /__version__\s*=\s*"([^"]+)"/.exec(versionSource)?.[1] ?? "unknown";
// Tells the screens (and anyone asking) which server is answering.
export const PLATFORM = "cloudflare";
