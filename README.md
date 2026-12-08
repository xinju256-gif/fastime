# Fastime 时钟与频率器件商城

Fastime 的静态商城。精选目录位于 `catalog.js`，原厂导入目录位于 `data/`，采购清单保存在用户的浏览器中。每个系列可以配置 `datasheetUrl` 和 `taobaoUrl`，分别指向原厂规格书和店铺商品。首页和联系我们共用页脚及右侧快捷栏，公司联系方式集中在 `site.js`。

## 本地运行

在仓库根目录运行 `python3 -m http.server 3000`，打开 `http://localhost:3000/`。商城前端无需安装依赖。

## 发现原厂资料

采集脚本从 SiTime、Microchip 和 Taitien 的公开页面及 sitemap 查找产品页和候选文档链接，按厂商分别输出 JSON。脚本遵循站点的 robots.txt、请求间隔和限流响应。页面解析基于原厂直接返回的 HTML 和 XML。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --require-hashes --only-binary=:all: -r scripts/requirements.txt
mkdir -p .fastime-import
.venv/bin/python scripts/crawl_catalog.py --limit 35 > .fastime-import/discovery.json
```

用 `--brand sitime`、`--brand microchip` 或 `--brand taitien` 单独采集。可重复指定 `--seed` 来选用已经确认的同品牌原厂目录入口。报告包含访问错误及剩余队列，适合定位权限问题和继续分批采集。任一目标品牌没有读取到 HTML 页面时，脚本返回非零状态并保留本次诊断输出。将报告中确认属于对应型号的 PDF 链接和核对过的型号参数录入 `catalog.js`。

云环境需要允许访问 `sitime.com`、`www.sitime.com`、`microchip.com`、`www.microchip.com`、`ww1.microchip.com`、`taitien.com` 和 `www.taitien.com`。

## 更新商城原厂目录

先安装上节的 Python 依赖。以下命令逐品牌下载原厂站点地图，核对公开型号页并归档允许批量读取的 PDF。已有成功记录会被复用。Microchip 的资料下载域名限制通用爬虫，商城会保留原厂型号页和公开标注的规格书链接。

```sh
for brand in sitime microchip taitien; do
  .venv/bin/python scripts/import_products.py "$brand" --phase index
  .venv/bin/python scripts/import_products.py "$brand" --phase pages
  .venv/bin/python scripts/import_products.py "$brand" --phase pdfs
done
.venv/bin/python scripts/import_products.py sitime --phase legacy
.venv/bin/python scripts/publish_catalog.py
```

公开商城读取 `data/official-products.js`。SiTime 的完整订购料号按系列索引，在搜索完整料号或订购前缀时按需加载。原厂索引覆盖其公开发布的记录，可编程系列的所有定制组合以原厂配置工具为准。下载的规格书及其 SHA-256 清单位于 `.fastime-import/documents/`。

## 更新原厂新闻和分类型号

安装上节的目录依赖后，可更新公开新闻归档和产品参数表。

```sh
.venv/bin/python -m pip install -r scripts/requirements-archives.txt
.venv/bin/python scripts/expand_catalog.py
.venv/bin/python scripts/import_news.py
```

新闻中心读取 `data/manufacturer-news.js`，每条记录使用固定的原文地址、厂商、标题和可获取的发布日期。产品更新基于现有目录补入原厂参数表和产品页资料。规格书库提供已收录和待补两种视图。

## 部署到 fastime.com.cn

1. 在 GitHub 仓库的 **Settings → Pages** 中选择 **Deploy from a branch**，设置为 `main` 和 `/ (root)`。仓库包含 `.nojekyll`，静态文件可直接发布。
2. 使用 GitHub 提供的 TXT 记录验证域名所有权后，在仓库 **Pages → Custom domain** 中保存 `fastime.com.cn`。
3. 核对现有 DNS 记录及用途后，在域名服务商处将根域名的 `@ A` 记录指向 GitHub Pages 的四个地址。需要 `www` 时，额外将 `www CNAME` 指向 `xinju256-gif.github.io`。
4. 等待 GitHub 校验 DNS 和签发证书，在 **Pages** 中启用 **Enforce HTTPS**，然后验证 `https://fastime.com.cn/` 和页面资源。

| DNS 类型 | 主机名 | 目标 |
| --- | --- | --- |
| A | @ | `185.199.108.153` |
| A | @ | `185.199.109.153` |
| A | @ | `185.199.110.153` |
| A | @ | `185.199.111.153` |
| CNAME | www（可选） | `xinju256-gif.github.io` |

[GitHub Pages 自定义域名文档](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)
