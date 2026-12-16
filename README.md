# Yuanbao search (WSA)

A DSH Host-only bundle that registers `tencent-wsa` as a `ctx.web` search provider, backed by Tencent Cloud Yuanbao Search `SearchPro` in **service API KEY mode**.

## What it does

- Sends one POST JSON request to `https://api.wsa.cloud.tencent.com/SearchPro` with `Authorization: Bearer <WSA_API_KEY>` and body `{"Query": ..., "Cnt": 10, "Switch": "open_summary", "Mode": 2, "Deeplinks": true}`.
- No signing and no npm dependencies; the bundle has no install scripts.
- Maps `Pages[]` (JSON strings) into the web seam's `sources[]`: `url`, `title`, `passage → snippet`, `content → summary`, `date → publishedAt` (ISO-8601 date).

## Flagship edition features

`index.js` sets three flagship-only options at the top of the file:

- `MODE = 2` mixes public web sources with authoritative vertical sources (`0` = web, `1` = vertical, `2` = mixed).
- `DEEPLINKS = true` requests attachment sub-links; they are used to fill `sources[]` only when the main results come back short, so they never displace a main result.
- `INDUSTRY` is left undefined on purpose: setting `gov` / `news` / `acad` / `finance` narrows every search to one vertical domain.

The flagship response also carries `authority_level` (0–5). Results are sorted by authority level first, then by the relevance `score`; the seam's `sources[]` has no authority field, so the value is used for ordering only.

**Downgrading to the general edition:** remove `Mode`, `Deeplinks` and `Industry` from the payload (set `MODE`/`DEEPLINKS`/`INDUSTRY` accordingly). The general edition rejects those parameters, and its QPS is higher (20 vs 5) at 4 CNY per 1,000 calls instead of 26.

## Credentials

Set this in `$DSH_HOME/.env` (never in `cordis.patch.yml`):

```text
WSA_API_KEY=sk-...
```

The key is created in the [WSA console](https://console.cloud.tencent.com/wsapi/index) under **Overview > Service API KEY**, and its plaintext is shown only once. See https://cloud.tencent.com/document/product/1806/130615.

`available()` only checks that the variable is present; it makes no network call. Without it the provider is unavailable and selecting it returns `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`.

## Select it

After installation, open **Plugins > Built-in plugin settings > Web search and fetch** and choose `tencent-wsa` in the **Search** dropdown (or set `web.searchProvider: tencent-wsa`). Do not select it before the credentials are in place.

## Billing

Tencent Cloud bills WSA pay-as-you-go, settled daily: general edition 4 CNY per 1,000 calls, flagship edition 26 CNY per 1,000 calls. Failed calls are not billed. The general edition has 20 QPS. WeChat Official Account content is not supported. See https://cloud.tencent.com/document/product/1806/121798 and https://cloud.tencent.com/document/product/1806/121804.

## Roll back

Disable or remove the bundle in Plugins, then set the Search dropdown back to `deepseek-search-api` (or turn off `dsh-tool-web`'s `search`). Already accrued charges are not refundable.
