# MoonTV Moviesquare Cloudflare Cron Worker

用于在 Cloudflare 平台定时抓取 `/moviesquare` 的**全部 23 份榜单数据**并写入 D1 数据库（`moviesquare_cache` 表）：
- 票房 Tab：`2026`、`all`（中国总榜）、`global`（全球）、`douban`（豆瓣 Top250）、以及 `2025`–`2011` 共 19 份
- 热映 Tab：`nowplaying`（影院热映）、`hotMovies`（豆瓣热门）、`hotTvShows`（热播新剧）、`hotVarietyShows`（热播综艺）共 4 份

## 定时时间

- Cron 表达式：`0 10,22 * * *`（Cloudflare Cron 使用 UTC 时间）
- 对应北京时间：**每天 06:00（UTC 22:00）** 与 **每天 18:00（UTC 10:00）**

## 部署步骤（二选一）

### 方式一：Cloudflare 控制台网页直接创建（无需命令行）

1. **配置 Pages 密钥**（可选）：
   - 打开 Cloudflare Pages 项目 `moontv` → **Settings → Environment variables**
   - 添加密钥 `MOVIESQUARE_CRON_SECRET`（如果不想新增，接口也会自动回退使用你已有的 `PASSWORD` 环境变量）
2. **创建 D1 表**（可选，代码也会自动 `CREATE TABLE IF NOT EXISTS`）：
   - 在 D1 控制台执行 `D1初始化.md` 末尾的 `moviesquare_cache` 建表 SQL
3. **创建 Cron Worker**：
   - 进入 Cloudflare Dashboard → **Workers & Pages → Create → Create Worker**，命名为 `moontv-moviesquare-cron`
   - 点 **Edit code**，把 `workers/moviesquare-cron/src/index.js` 的内容完整粘贴进去并 **Deploy**
4. **配置环境变量**：
   - 在该 Worker 的 **Settings → Variables and Secrets** 中添加：
     - `TARGET_BASE_URL` = `https://moontv-ebr.pages.dev`
     - `CRON_SECRET` = 与 Pages 里的 `MOVIESQUARE_CRON_SECRET`（或 `PASSWORD`）一致
5. **配置 Cron Trigger**：
   - 在该 Worker 的 **Settings → Trigger Events → Cron Triggers** 添加：`0 10,22 * * *`
6. **立即手动测试一次**（预热 D1）：
   - 访问 `https://<你的worker域名>/run?secret=<你的CRON_SECRET>`，看到 `totalSucceeded: 23` 即全部写入 D1 成功。

### 方式二：使用 Wrangler CLI 部署

```bash
cd workers/moviesquare-cron
npx wrangler secret put CRON_SECRET
npx wrangler deploy
```
