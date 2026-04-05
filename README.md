# Shopify Order Auto Printer

本项目是一个本地运行的 Shopify 订单自动打印工具，适用于 Windows 环境，并带有可视化控制台。  
This project is a local Shopify order auto-printing tool for Windows with a built-in dashboard.

这个公开版本已经清理过，不包含真实店铺、真实 API 凭证、打印记录或客户数据。  
This public version is sanitized and does not include any real store data, API credentials, print history, or customer data.

## 项目用途 | What It Does

- 自动轮询 Shopify 后台订单  
  Polls Shopify Admin orders automatically
- 只打印启动后的新订单  
  Prints only new orders created after the service starts
- 支持热敏纸打印和本地 Windows 打印机  
  Supports thermal label printing and local Windows printers
- 提供本地控制台，可调整打印字段、顺序、字号、纸张尺寸  
  Includes a local dashboard for configuring print fields, order, font sizes, and paper size
- 支持手动补打最近缓存订单  
  Supports manual reprint for recently cached orders

## 公开版说明 | Public Template Notes

这个仓库适合直接发给客户或上传到 GitHub。  
This repository is suitable for client delivery or direct publishing to GitHub.

已移除内容：  
Removed from this public version:

- 真实 `.env` 配置  
  Real `.env` configuration
- 真实店铺域名和 app secret  
  Real store domain and app secrets
- `data/state.json` 状态文件  
  Runtime state file `data/state.json`
- `print-jobs/` 打印记录  
  `print-jobs/` print output files
- 本地日志和测试数据  
  Local logs and test data

## 目录结构 | Project Structure

- `src/`  
  服务端逻辑 / service logic
- `ui/`  
  本地控制台界面 / local dashboard UI
- `scripts/`  
  PowerShell 辅助脚本 / PowerShell helper scripts
- `tests/`  
  基础测试 / basic tests
- `.env.example`  
  配置模板 / configuration template

## 快速开始 | Quick Start

1. 安装 Node.js  
   Install Node.js
2. 复制 `.env.example` 为 `.env`  
   Copy `.env.example` to `.env`
3. 填入你自己的配置  
   Fill in your own configuration:
   - `SHOPIFY_STORE_DOMAIN`
   - `SHOPIFY_ADMIN_API_TOKEN`
   - 或 `SHOPIFY_APP_CLIENT_ID` + `SHOPIFY_APP_CLIENT_SECRET`  
     or `SHOPIFY_APP_CLIENT_ID` + `SHOPIFY_APP_CLIENT_SECRET`
   - `PRINTER_NAME`
4. 启动服务  
   Start the service

```powershell
npm start
```

本地控制台地址：  
Local dashboard:

- [http://127.0.0.1:4545](http://127.0.0.1:4545)

## 建议首次配置 | Recommended First Configuration

首次使用建议先开启安全模式：  
For the first run, use safe settings:

```env
DRY_RUN=true
INITIAL_SYNC_MODE=skip-existing
IGNORE_TEST_ORDERS=true
```

这样可以先检查打印格式，再切换成真实打印。  
This lets you verify the print layout before enabling real printing.

## 认证方式 | Authentication

支持以下认证优先级：  
Supported authentication priority:

1. `SHOPIFY_ADMIN_API_TOKEN`
2. `SHOPIFY_APP_CLIENT_ID` + `SHOPIFY_APP_CLIENT_SECRET`
3. 本机 Shopify CLI 登录状态  
   Local Shopify CLI login on the same machine

## 运行时文件 | Runtime Files

程序运行时可能会生成：  
The service may generate:

- `data/state.json`
- `print-jobs/`（当 `SAVE_PRINT_JOBS=true` 时）  
  `print-jobs/` when `SAVE_PRINT_JOBS=true`

这些都已经加入 `.gitignore`。  
These files are already included in `.gitignore`.

## 辅助脚本 | Helper Scripts

列出本机打印机：  
List installed printers:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\list-printers.ps1
```

注册开机自启任务：  
Register a Windows startup task:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\register-startup-task.ps1
```

## 推送到 GitHub | Push to GitHub

如果你是从本地新建仓库，可以这样推送：  
If you are starting from a fresh local repository, you can push like this:

```powershell
git init
git add .
git commit -m "Initial public release"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```

## 适用场景 | Recommended Use Cases

- Shopify 商家本地自动打印订单  
  Local automatic order printing for Shopify merchants
- 直播电商订单快速出单  
  Fast label printing for live commerce orders
- 热敏标签打印工作流  
  Thermal label printing workflows
- 给客户交付可自行配置的 Shopify 打印工具  
  Delivering a self-configurable Shopify printing tool to clients
