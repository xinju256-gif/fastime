const symbols = {
  cart: '<circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2 3h3l2.3 12h12l2-8H6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/><circle cx="8" cy="6" r="1.5" fill="white"/><circle cx="15" cy="12" r="1.5" fill="white"/>',
  document: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  chat: '<path d="M19 11a6 6 0 0 1-6 6H7l-3 3v-5a6 6 0 0 1-1-4 6 6 0 0 1 6-6h4a6 6 0 0 1 6 6Z"/><path d="M8 11h.01m4 0h.01m4 0h.01"/>',
  top: '<path d="M5 5h14m-7 14V9m-5 5 5-5 5 5"/>',
  phone: '<path d="M6 3h3l2 5-2 2a12 12 0 0 0 5 5l2-2 5 2v3a3 3 0 0 1-3 3C10 20 4 14 3 6a3 3 0 0 1 3-3Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',

};

export function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + symbols[name] + "</svg>";
}

const contact = {
  company: "上海芯聚电子科技有限公司",
  address: "上海市长宁区延安西路华敏翰尊国际726栋22楼I座",
  phone: "+86 21 6227 1972",
  tel: "+862162271972",
  email: "sales@simacity.com.cn",
};
const isContactPage = document.body.dataset.page === "contact";
const isInterior = Boolean(document.body.dataset.page);
const home = isInterior ? "index.html" : "";

function qrCodes(showOfficial = false) {
  return `<div class="qr-grid">
    <figure><img src="assets/simacity-qr.png" width="491" height="491" alt="芯聚 SIMACITY 企业微信二维码">${showOfficial ? "<figcaption>企业微信</figcaption>" : ""}</figure>
    ${showOfficial ? '<figure><img src="assets/wechat-official.jpg" width="1280" height="1280" alt="芯聚微信公众号二维码"><figcaption>微信公众号</figcaption></figure>' : ""}
  </div>`;
}

function contactMethods() {
  return `<address class="contact-methods">
    <div>${icon("pin")}<span>${contact.address}</span></div>
    <a href="tel:${contact.tel}">${icon("phone")}${contact.phone}</a>
    <a href="mailto:${contact.email}">${icon("mail")}${contact.email}</a>
  </address>`;
}

document.querySelector("[data-site-header]").innerHTML = `
  <div class="utility"><div class="wrap utility-inner"><span>FASTIME.COM.CN <i></i> 一站式时钟选型采购平台</span><a href="tel:${contact.tel}">${icon("phone")} ${contact.phone}</a></div></div>
  <header class="header">
    <div class="wrap head-inner">
      <a class="logo" href="${home}#top" aria-label="SIMACITY Fastime 首页"><img src="assets/simacity.png" alt="SIMACITY"><span></span><b>FASTIME<span>.</span></b></a>
      <nav aria-label="主导航">${[
        ["首页", home + "#top", !isInterior],
        ...Object.entries({ products:"产品中心", solutions:"应用方案", technical:"技术资源", service:"采购服务" }).map(([key,title]) =>
          [title, "guide.html?section=" + key, document.body.dataset.page === "guide" && (new URLSearchParams(location.search).get("section") || "products") === key]),
        ["新闻中心","news.html",document.body.dataset.page === "news"],
        ["联系我们","contact.html",isContactPage]
      ].map(([title,link,active]) => `<a ${active ? 'class="active" aria-current="page"' : ""} href="${link}">${title}</a>`).join("")}</nav>
      ${isInterior ? '<a class="cart-button" href="index.html#purchase-list">' + icon("cart") + ' 采购清单</a>' : '<button class="cart-button" id="open-cart">' + icon("cart") + ' 采购清单 <b id="cart-count">0</b></button>'}
    </div>
  </header>`;

document.querySelector("[data-site-footer]").innerHTML = `
  <footer class="site-footer">
    <div class="wrap footer-grid">
      <div class="footer-contact">
        <a class="footer-brand" href="${home}#top"><strong>FASTIME<span>.</span></strong></a>
        <h2>${contact.company}</h2>
        ${contactMethods()}
      </div>
      <nav class="footer-links" aria-label="选型与采购">
        <h2>选型与采购</h2>
        <a href="guide.html?view=directory">全站栏目索引</a><a href="${home}#catalog">产品选型</a><a href="${home}#brands">厂商索引</a><a href="${home}#purchase-list">采购清单</a><a href="guide.html?section=service&topic=orders">订单与售后查询</a>
      </nav>
      <nav class="footer-links" aria-label="技术与服务">
        <h2>技术与服务</h2>
        <a href="guide.html?section=service&topic=programming">可编程晶振烧录</a><a href="guide.html?section=solutions">应用方案</a><a href="guide.html?section=technical&topic=pdf">原厂规格书</a><a href="guide.html?section=service&topic=sample">样品申请</a><a href="guide.html?section=service&topic=invoice">开票与交付</a><a href="news.html">新闻中心</a><a href="contact.html">联系我们</a>
      </nav>
      <div class="footer-qr"><h2>微信联系</h2>${qrCodes(true)}</div>
    </div>
    <div class="wrap footer-bottom"><span>© ${contact.company} · fastime.com.cn</span><a href="#top">返回顶部 ↑</a></div>
  </footer>
  <aside class="quick-actions" aria-label="快捷操作">
    <button type="button" id="open-contact">${icon("chat")}<span>微信客服</span></button>
    ${isInterior ? '<a href="index.html#purchase-list">' + icon("cart") + '<span>采购清单</span></a>' : '<button type="button" id="quick-cart">' + icon("cart") + '<span>采购清单</span></button>'}
    <a href="#top">${icon("top")}<span>返回顶部</span></a>
  </aside>
  <dialog id="contact-dialog" aria-labelledby="quick-contact-title">
    <div class="dialog-head"><div><h2 id="quick-contact-title">联系芯聚</h2><p>${contact.company}</p></div><form method="dialog"><button class="close" aria-label="关闭联系窗口">×</button></form></div>
    <div class="dialog-body contact-dialog-body">${qrCodes()}${contactMethods()}</div>
    <div class="dialog-actions"><a class="outline" href="contact.html">查看联系页面 ↗</a></div>
  </dialog>`;

document.getElementById("open-contact").addEventListener("click", () => {
  document.getElementById("contact-dialog").showModal();
});

const contactPage = document.querySelector("[data-contact-page]");
if (contactPage) {
  contactPage.innerHTML = `
    <section class="contact-panel" aria-labelledby="company-heading">
      <h2 id="company-heading">${contact.company}</h2>
      ${contactMethods()}
      <div class="contact-actions"><a class="primary" href="mailto:${contact.email}">发送邮件</a><a class="outline" href="tel:${contact.tel}">拨打电话</a></div>
    </section>
    <section class="contact-panel" aria-labelledby="wechat-heading"><h2 id="wechat-heading">微信联系</h2>${qrCodes()}</section>`;
}

document.querySelectorAll("[data-icon]").forEach(element => {
  element.innerHTML = icon(element.dataset.icon);
});
