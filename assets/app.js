const SQL_JS_URL = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js";
const DB_KEY = "campus_secondhand_sqlite_db";

const categoryLabels = {
    Book: "图书",
    DailyGoods: "生活用品",
    Electronics: "电子产品",
    Furniture: "家具",
    Sports: "运动用品"
};

let SQL;
let db;

async function loadSqlJsScript() {
    if (window.initSqlJs) return;
    await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = SQL_JS_URL;
        script.onload = resolve;
        script.onerror = () => reject(new Error("sql.js 加载失败，请检查网络或 CDN"));
        document.head.appendChild(script);
    });
}

function bytesToBase64(bytes) {
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
}

function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

async function initDatabase() {
    await loadSqlJsScript();
    SQL = await window.initSqlJs({
        locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`
    });
    const saved = localStorage.getItem(DB_KEY);
    db = saved ? new SQL.Database(base64ToBytes(saved)) : new SQL.Database();
    db.run("PRAGMA foreign_keys = ON;");
    if (!saved) {
        const schema = await fetch("sql/schema.sql").then((res) => res.text());
        db.run(schema);
        saveDatabase();
    }
}

function saveDatabase() {
    localStorage.setItem(DB_KEY, bytesToBase64(db.export()));
}

function exec(sql, params = []) {
    db.run(sql, params);
    saveDatabase();
}

function query(sql, params = []) {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
}

function scalar(sql, params = []) {
    const rows = query(sql, params);
    const first = rows[0] || {};
    return first[Object.keys(first)[0]];
}

function formatValue(key, value) {
    if (key === "status") return Number(value) === 1 ? '<span class="badge sold">已售出</span>' : '<span class="badge">未售出</span>';
    if (key === "category") return categoryLabels[value] || value;
    if (key === "price" || key === "平均价格") return `￥${Number(value).toFixed(2)}`;
    return value ?? "";
}

function renderTable(targetId, rows, emptyText = "暂无数据") {
    const target = document.getElementById(targetId);
    if (!target) return;
    if (!rows.length) {
        target.innerHTML = `<p class="muted">${emptyText}</p>`;
        return;
    }
    const keys = Object.keys(rows[0]);
    const head = keys.map((key) => `<th>${key}</th>`).join("");
    const body = rows.map((row) => `<tr>${keys.map((key) => `<td>${formatValue(key, row[key])}</td>`).join("")}</tr>`).join("");
    target.innerHTML = `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderStats() {
    const total = scalar("SELECT COUNT(*) AS total FROM item;");
    const avg = scalar("SELECT AVG(price) AS avg_price FROM item;");
    const top = query(`
        SELECT u.user_name || '（' || u.user_id || '）' AS user, COUNT(i.item_id) AS item_count
        FROM user AS u
        JOIN item AS i ON u.user_id = i.seller_id
        GROUP BY u.user_id
        ORDER BY item_count DESC, u.user_id
        LIMIT 1;
    `)[0];
    const sold = scalar("SELECT COUNT(*) AS sold FROM item WHERE status = 1;");
    const boxes = [
        ["商品总数", total],
        ["已售商品", sold],
        ["平均价格", `￥${Number(avg || 0).toFixed(2)}`],
        ["发布最多用户", top ? `${top.user} ${top.item_count}件` : "暂无"]
    ];
    const target = document.getElementById("stats");
    if (target) {
        target.innerHTML = boxes.map(([label, value]) => `<div class="stat"><span class="muted">${label}</span><strong>${value}</strong></div>`).join("");
    }
}

function allItems() {
    return query(`
        SELECT i.item_id, i.item_name, i.category, i.price, i.status, i.seller_id, u.user_name AS seller_name
        FROM item AS i
        JOIN user AS u ON i.seller_id = u.user_id
        ORDER BY i.item_id;
    `);
}

function allUsers() {
    return query("SELECT user_id, user_name, phone FROM user ORDER BY user_id;");
}

function allOrders() {
    return query(`
        SELECT o.order_id, o.item_id, i.item_name, o.buyer_id, u.user_name AS buyer_name, o.order_date
        FROM orders AS o
        JOIN item AS i ON o.item_id = i.item_id
        JOIN user AS u ON o.buyer_id = u.user_id
        ORDER BY o.order_id;
    `);
}

function renderBaseTables() {
    renderTable("itemsTable", allItems());
    renderTable("usersTable", allUsers());
    renderTable("ordersTable", allOrders());
    renderStats();
}

const queryGroups = [
    {
        title: "所有未售出的商品",
        sql: "SELECT * FROM unsold_item_view ORDER BY item_id;"
    },
    {
        title: "价格大于 30 的商品",
        sql: "SELECT item_id, item_name, category, price, status FROM item WHERE price > 30 ORDER BY price;"
    },
    {
        title: "生活用品类商品",
        sql: "SELECT item_id, item_name, category, price, status FROM item WHERE category = 'DailyGoods' ORDER BY item_id;"
    },
    {
        title: "u001 发布的所有商品",
        sql: "SELECT item_id, item_name, category, price, status FROM item WHERE seller_id = 'u001' ORDER BY item_id;"
    },
    {
        title: "所有已售商品及其买家姓名",
        sql: `
            SELECT i.item_name, u.user_name AS buyer_name
            FROM orders AS o
            JOIN item AS i ON o.item_id = i.item_id
            JOIN user AS u ON o.buyer_id = u.user_id
            ORDER BY o.order_id;
        `
    },
    {
        title: "每个订单：商品名 + 买家名 + 日期",
        sql: `
            SELECT i.item_name, u.user_name AS buyer_name, o.order_date
            FROM orders AS o
            JOIN item AS i ON o.item_id = i.item_id
            JOIN user AS u ON o.buyer_id = u.user_id
            ORDER BY o.order_date;
        `
    },
    {
        title: "卖家是 u001 的商品是否被购买",
        sql: `
            SELECT i.item_id, i.item_name,
                   CASE WHEN o.order_id IS NULL THEN '未购买' ELSE '已购买' END AS purchased
            FROM item AS i
            LEFT JOIN orders AS o ON i.item_id = o.item_id
            WHERE i.seller_id = 'u001'
            ORDER BY i.item_id;
        `
    },
    {
        title: "每类商品数量",
        sql: "SELECT category, COUNT(*) AS 商品数量 FROM item GROUP BY category ORDER BY 商品数量 DESC;"
    },
    {
        title: "发布商品数量最多的用户",
        sql: `
            SELECT u.user_id, u.user_name, COUNT(i.item_id) AS 发布数量
            FROM user AS u
            JOIN item AS i ON u.user_id = i.seller_id
            GROUP BY u.user_id
            ORDER BY 发布数量 DESC, u.user_id
            LIMIT 1;
        `
    },
    {
        title: "已售商品视图：商品名 + 买家ID",
        sql: "SELECT * FROM sold_item_view ORDER BY item_name;"
    }
];

function renderQueries() {
    const target = document.getElementById("queryList");
    if (!target) return;
    target.innerHTML = queryGroups.map((item, index) => `
        <article class="query-card">
            <h3>${item.title}</h3>
            <code class="sql">${item.sql.trim().replace(/\s+/g, " ")}</code>
            <div id="queryResult${index}"></div>
        </article>
    `).join("");
    queryGroups.forEach((item, index) => renderTable(`queryResult${index}`, query(item.sql)));
}

function setMessage(text, isError = false) {
    const target = document.getElementById("message");
    if (!target) return;
    target.textContent = text;
    target.className = isError ? "message error" : "message";
}

function nextId(prefix, table, column) {
    const current = scalar(`SELECT MAX(CAST(SUBSTR(${column}, 2) AS INTEGER)) AS max_id FROM ${table};`) || 0;
    return `${prefix}${String(Number(current) + 1).padStart(3, "0")}`;
}

function bindItemActions() {
    const addForm = document.getElementById("addItemForm");
    if (addForm) {
        addForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const data = new FormData(addForm);
            try {
                exec(
                    "INSERT INTO item (item_id, item_name, category, price, status, seller_id) VALUES (?, ?, ?, ?, 0, ?);",
                    [nextId("i", "item", "item_id"), data.get("item_name"), data.get("category"), Number(data.get("price")), data.get("seller_id")]
                );
                addForm.reset();
                refresh();
                setMessage("已插入新商品，刷新表格后可以看到新增记录。");
            } catch (error) {
                setMessage(error.message, true);
            }
        });
    }

    const updatePrice = document.getElementById("updatePrice");
    if (updatePrice) {
        updatePrice.addEventListener("click", () => {
            try {
                exec("UPDATE item SET price = ? WHERE item_id = ?;", [66, "i003"]);
                refresh();
                setMessage("已将 i003 Microcontroller 的价格修改为 66。");
            } catch (error) {
                setMessage(error.message, true);
            }
        });
    }

    const deleteUnsold = document.getElementById("deleteUnsold");
    if (deleteUnsold) {
        deleteUnsold.addEventListener("click", () => {
            try {
                const target = query("SELECT item_id FROM item WHERE status = 0 ORDER BY item_id DESC LIMIT 1;")[0];
                if (!target) throw new Error("当前没有可删除的未售商品");
                exec("DELETE FROM item WHERE item_id = ? AND status = 0;", [target.item_id]);
                refresh();
                setMessage(`已删除未售商品 ${target.item_id}。`);
            } catch (error) {
                setMessage(error.message, true);
            }
        });
    }

    const purchaseForm = document.getElementById("purchaseForm");
    if (purchaseForm) {
        purchaseForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const data = new FormData(purchaseForm);
            const itemId = data.get("item_id");
            const buyerId = data.get("buyer_id");
            const orderDate = data.get("order_date");
            try {
                db.run("BEGIN TRANSACTION;");
                db.run("INSERT INTO orders (order_id, item_id, buyer_id, order_date) VALUES (?, ?, ?, ?);", [nextId("o", "orders", "order_id"), itemId, buyerId, orderDate]);
                db.run("UPDATE item SET status = 1 WHERE item_id = ?;", [itemId]);
                db.run("COMMIT;");
                saveDatabase();
                refresh();
                setMessage(`购买成功：${buyerId} 已购买 ${itemId}。`);
            } catch (error) {
                try { db.run("ROLLBACK;"); } catch (_) {}
                setMessage(error.message, true);
            }
        });
    }

    const reset = document.getElementById("resetDb");
    if (reset) {
        reset.addEventListener("click", () => {
            localStorage.removeItem(DB_KEY);
            location.reload();
        });
    }
}

function populateSelects() {
    const seller = document.getElementById("sellerSelect");
    if (seller) {
        seller.innerHTML = allUsers().map((u) => `<option value="${u.user_id}">${u.user_name}（${u.user_id}）</option>`).join("");
    }
    const buyer = document.getElementById("buyerSelect");
    if (buyer) {
        buyer.innerHTML = allUsers().map((u) => `<option value="${u.user_id}">${u.user_name}（${u.user_id}）</option>`).join("");
    }
    const unsold = document.getElementById("unsoldSelect");
    if (unsold) {
        unsold.innerHTML = query("SELECT item_id, item_name FROM item WHERE status = 0 ORDER BY item_id;")
            .map((i) => `<option value="${i.item_id}">${i.item_name}（${i.item_id}）</option>`).join("");
    }
    const date = document.getElementById("orderDate");
    if (date && !date.value) date.value = new Date().toISOString().slice(0, 10);
}

function refresh() {
    populateSelects();
    renderBaseTables();
    renderQueries();
}

document.addEventListener("DOMContentLoaded", async () => {
    try {
        await initDatabase();
        bindItemActions();
        refresh();
    } catch (error) {
        document.body.insertAdjacentHTML("afterbegin", `<div class="panel message error">初始化失败：${error.message}</div>`);
    }
});
