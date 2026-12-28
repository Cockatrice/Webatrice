from configparser import ConfigParser
from pathlib import Path


config = ConfigParser(interpolation=None, delimiters=("=",))
config.optionxform = str
config.read_string(Path(".tx/config").read_text(encoding="utf-8"), source=".tx/config")

resource = "o:cockatrice:p:cockatrice:r:webclient-src-i18n-default-json--master"
if config.defaults() or set(config.sections()) != {"main", resource}:
    raise SystemExit(".tx/config must contain only [main] and the Webatrice resource")
if dict(config["main"]) != {"host": "https://app.transifex.com"}:
    raise SystemExit(".tx/config must use https://app.transifex.com")

settings = config[resource]
expected = {
    "source_lang": "en",
    "source_file": "packages/webatrice/src/i18n-default.json",
    "file_filter": "packages/webatrice/public/locales/<lang>/translation.json",
    "type": "KEYVALUEJSON",
}
for key, value in expected.items():
    if settings.get(key) != value:
        raise SystemExit(f".tx/config must set {key} to {value}")
if settings.keys() - expected.keys() - {"resource_name", "minimum_perc"}:
    raise SystemExit(".tx/config contains unsupported resource settings")
if not 0 <= settings.getint("minimum_perc", 0) <= 100:
    raise SystemExit(".tx/config minimum_perc must be between 0 and 100")

if not Path(settings["source_file"]).is_file():
    raise SystemExit(".tx/config source_file is missing")
if not any(path.is_file() for path in Path().glob(settings["file_filter"].replace("<lang>", "*"))):
    raise SystemExit(".tx/config file_filter matches no translations")
