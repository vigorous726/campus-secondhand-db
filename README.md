# 校园二手交易平台数据库系统

在线访问网址：部署后填写，例如 `https://你的用户名.github.io/campus-secondhand-db/`

这是一个满足数据库大作业要求的静态网页项目。系统使用 `sql.js` 在浏览器中运行 SQLite 数据库，数据库会持久化到浏览器 `localStorage`，页面刷新后数据仍然保留。

## 页面

- `index.html`：首页、导航、基本查询、连接查询、聚合统计、视图展示
- `items.html`：商品列表、插入新商品、修改商品价格、删除未售商品、购买商品事务
- `users.html`：用户列表
- `orders.html`：订单列表

## 本地运行

直接双击 HTML 时，部分浏览器会限制读取 `sql/schema.sql`，建议用本地静态服务器打开：

```powershell
py -m http.server 8000
```

浏览器访问：

```text
http://localhost:8000/
```

## 部署为在线网址

推荐使用 GitHub Pages：

1. 新建 GitHub 仓库，例如 `campus-secondhand-db`。
2. 上传本项目全部文件。
3. 进入仓库 `Settings -> Pages`。
4. `Source` 选择 `Deploy from a branch`。
5. `Branch` 选择 `main`，目录选择 `/root`。
6. 保存后等待 Pages 发布。
7. 获得网址，例如 `https://你的用户名.github.io/campus-secondhand-db/`。

也可以使用 Netlify 或 Vercel，把本目录作为静态站点部署即可。

## 数据库实现

数据库脚本位于 `sql/schema.sql`，包含：

- 创建 `user`、`item`、`orders` 三张表
- 主键、非空、外键、价格检查、状态检查
- `orders.item_id` 唯一约束，保证每个商品最多交易一次
- 触发器 `prevent_buying_sold_item`，阻止已售商品再次购买
- 触发器 `mark_item_sold_after_order`，新增订单后自动修改商品 `status = 1`
- 触发器 `prevent_unsell_ordered_item`，阻止已有订单商品被改回未售
- 视图 `sold_item_view` 和 `unsold_item_view`

## 操作说明

在 `items.html` 中可以完成：

- 插入一个自定义新商品
- 将 `i003 Microcontroller` 价格修改为 `66`
- 删除一个未售出的商品
- 选择未售商品、买家和日期后执行购买

在 `index.html` 中可以查看：

- 查询所有未售出的商品
- 查询价格大于 30 的商品
- 查询生活用品类商品
- 查询 `u001` 发布的所有商品
- 查询所有已售商品及其买家姓名
- 查询每个订单的商品名、买家名和日期
- 查询卖家是 `u001` 的商品是否被购买
- 商品总数、每类商品数量、平均价格、发布商品最多用户
- 已售商品视图和未售商品视图

## 安全性说明

1. 防止普通用户删除数据：实际系统中应按角色授权，普通用户只授予 `SELECT` 权限，不授予 `DELETE`、`UPDATE`、`INSERT` 等写权限；后端接口也要校验登录用户角色，避免仅依赖前端按钮隐藏。
2. 限制用户只能查询数据：为普通用户创建只读数据库账号或只读接口，只开放查询页面和查询 SQL；数据库层可以使用 `GRANT SELECT`，不开放写操作权限。

## 并发与恢复说明

1. 两个用户同时购买同一商品时，可能同时看到商品未售出并提交订单，导致重复购买冲突。
2. 解决办法是使用事务和锁。购买时在同一事务中检查商品状态、插入订单、修改商品状态，并使用 `orders.item_id UNIQUE` 和触发器兜底；在服务器数据库中还可以使用行级锁，例如 `SELECT ... FOR UPDATE`。
3. 系统崩溃后应通过数据库日志和事务机制恢复。已提交事务会保留，未提交事务回滚；定期备份数据库也可以恢复误删或硬件故障造成的数据丢失。
