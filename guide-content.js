import { selectionGroups } from "./guide-products.js";
import { applicationGroups } from "./guide-applications.js";
import { libraryGroups } from "./guide-library.js";

// Product names match the classifications in the manufacturer's catalog.
export const sections = {
  products: {
    name: "产品中心", intro: "先确定器件在电路中的作用，再选择频率、输出接口和工作温度。",
    topics: [
      {id:"crystal", title:"石英晶体", types:["石英晶体"], intro:"配合 MCU 或专用起振电路使用，适合需要外接无源晶体的设计。", checks:["将负载电容与板上寄生电容一并计算。","核对等效串联电阻、驱动功率及芯片的起振裕量。"]},
      {id:"resonator", title:"谐振器", types:["谐振器"], intro:"为振荡电路提供频率基准，需与芯片端的激励和检测电路匹配。", checks:["先确认谐振器技术及匹配电路。","按参考设计核对引脚、封装与布线。"]},
      {id:"mems", title:"MEMS 振荡器", types:["MEMS 振荡器"], intro:"片内集成谐振与驱动电路，为处理器、接口或射频电路提供时钟输出。", checks:["确认标称频率、供电和单端或差分输出。","核对使能脚逻辑、启动时间和抖动积分带宽。"]},
      {id:"xo", title:"石英振荡器 XO", types:["石英振荡器"], intro:"选用有源石英振荡器时，应同时检查接收端电平和系统频率误差预算。", checks:["区分初始频差、温漂与老化。","确认负载、占空比和工作电压。"]},
      {id:"tcxo", title:"温补晶振 TCXO", types:["TCXO"], intro:"通过温度补偿降低环境温度变化带来的频率偏移。", checks:["按完整工作温区比较频率稳定度。","核对上电稳定时间、相噪及长期老化。"]},
      {id:"vcxo", title:"压控晶振 VCXO", types:["VCXO"], intro:"通过控制电压微调输出频率，可用于锁相环的受控振荡源。", checks:["用环路误差预算校核绝对牵引范围。","核对调谐斜率、线性度和允许控制电压。"]},
      {id:"ocxo", title:"恒温晶振 OCXO", types:["OCXO"], intro:"利用恒温控制稳定频率，适合对温漂和保持性能要求较高的系统。", checks:["分别核对预热功耗和稳态功耗。","结合断开参考源的时长评估老化与保持误差。"]},
      {id:"generator", title:"时钟发生器", types:["时钟发生器"], intro:"由参考输入生成一个或多个时钟域。", checks:["列出每路输出的频率、格式与相位关系。","检查配置方式、上电默认值及失锁行为。"]},
      {id:"buffer", title:"时钟缓冲器", types:["时钟缓冲器"], intro:"将参考时钟分配给多个接收端。", checks:["核对输入共模电压和终端匹配。","用通道间偏斜及附加抖动校核分配预算。"]},
      {id:"jitter", title:"抖动衰减器", types:["抖动衰减器"], intro:"利用环路对参考时钟进行抖动清理。", checks:["确认参考源的抖动频谱及目标积分带宽。","核对环路带宽、输入切换和参考丢失行为。"]},
      {id:"other", title:"其他时钟器件", types:["时钟器件"], intro:"按原厂型号进一步确认器件功能、接口及订购状态。", checks:["打开型号页核对器件在时钟树中的位置。","对缺少的规格书，可带完整料号联系芯聚。"]}
    ]
  },
  solutions: {
    name:"应用方案", intro:"从时钟链路、系统接口与工况出发，定位需要对比的器件类型。",
    topics:[
      {id:"network",title:"通信与网络同步",intro:"从参考输入、频率锁定到输出分配，逐级分配相噪和抖动预算。",types:["TCXO","抖动衰减器","时钟缓冲器"],checks:["参考源：确认输入类型、切换条件及失锁时允许的偏差。","清理与分配：按实际积分频带检查抖动，再核对每个输出端口。"]},
      {id:"industrial",title:"工业控制与采集",intro:"现场设备需兼顾宽温运行、冷启动与采样时序。",types:["石英晶体","MEMS 振荡器","石英振荡器"],checks:["按机箱内实际温度选择等级，并预留启动时间。","多通道采集系统要同时核对采样时钟偏斜和噪声。"]},
      {id:"portable",title:"低功耗与可穿戴",intro:"低频参考通常在休眠阶段持续运行，平均电流和唤醒时序会直接影响续航。",types:["石英晶体","MEMS 振荡器"],checks:["按休眠和工作占空比分别计算电流。","核对低频时钟精度、启动时间以及主芯片的输入条件。"]},
      {id:"instrument",title:"测试测量与频率基准",intro:"测量设备的误差预算需要同时考虑短期稳定性与校准间隔内的长期漂移。",types:["OCXO","TCXO","VCXO"],checks:["区分预热后准确度、短期波动与年度老化。","按校准周期和环境温度选择参考源，并评估供电与散热。"]},
      {id:"compute",title:"计算与高速互连",intro:"为多个高速接口构建时钟树时，需要统一考虑接口规范与各接收端的参考方式。",types:["时钟发生器","时钟缓冲器","抖动衰减器"],checks:["确认各接口支持的参考时钟架构与扩频方式。","按接收端规范核对差分电平、终端、跨通道偏斜和抖动。"]}
    ]
  },
  technical: {
    name:"技术资源", intro:"查找型号资料，核对频率、输出接口和订购后缀。",
    topics:[
      {id:"pdf",title:"原厂规格书库",intro:"按厂商或型号检索已建立对应关系的原厂规格书。"},
      {id:"frequency",title:"频率与稳定度",intro:"器件的标称频率与允许偏差是两个独立的选型条件。",checks:["单位换算：1 MHz 等于 1,000 kHz。32.768 kHz 等于 0.032768 MHz。","误差换算：25 MHz 的 10 ppm 对应 250 Hz。将初始偏差、温漂、供电影响和老化纳入系统预算。"]},
      {id:"output",title:"输出接口与负载",intro:"根据接收器的数据手册选择输出制式，并核对板级连接。",checks:["单端时钟要核对逻辑阈值、负载电容和上升时间。","差分时钟要核对电平、共模电压、耦合方式和终端电阻。"]},
      {id:"noise",title:"相位噪声与抖动",intro:"相噪描述偏离载频不同距离处的噪声，积分抖动与积分频带有关。",checks:["对比两个型号前，先统一载频、积分带宽、单位与测试条件。","核对原厂给出的是典型值还是保证值，以及结果是否包含离散杂散。"]},
      {id:"package",title:"封装与引脚",intro:"相同外形尺寸的器件可能存在不同的引脚定义。",checks:["核对封装长宽高、焊盘推荐图、引脚一方向及使能脚。","替换型号前检查电源引脚、输出脚、悬空脚以及回流焊曲线。"]},
      {id:"number",title:"型号规则与订购后缀",intro:"完整订购料号用于指定具体配置。系列名适合初筛，询价时请保留全部后缀。",checks:["检查订购表中的频率、供电、稳定度、温区、封装及包装代码。","在 SiTime 系列详情中选择「查看订购料号」，可浏览原厂索引并打开对应型号页。"]}
    ]
  },
  service: {
    name:"采购服务", intro:"从样品验证到批量询价，按采购阶段准备资料。",
    topics:[
      {id:"sample",title:"样品申请",intro:"填写验证所需的型号、数量和项目条件，生成发给芯聚销售的邮件草稿。"},
      {id:"quote",title:"批量询价",intro:"整理需求数量和目标交期，向芯聚获取对应配置的报价。",checks:["将所需型号加入采购清单，逐项确认数量。","导出 CSV 并附在询价邮件中，注明目标交期、币种及收货城市。"]},
      {id:"replace",title:"替代选型",intro:"提供原型号和不能变动的系统条件，便于逐项核对候选器件。",checks:["准备原型号、原厂规格书及需要替换的原因。","按引脚、尺寸、电气接口、时钟性能和温度等级逐项核对，样机验证后再确认。"]},
      {id:"order",title:"下单与支付",intro:"平台支持采购清单询价和淘宝商品搜索。",checks:["向芯聚采购时，通过销售确认完整料号、数量、单价及付款条件。","进入淘宝后，请核对卖家、商品规格、交期与订单金额，再通过平台结算。"]},
      {id:"packing",title:"丝印、批次与包装",intro:"到货核验应结合原包装标签、批次号与订单料号。",checks:["器件表面丝印可能简化，保留卷盘标签和批号照片用于核对。","确认散料、剪带或整盘要求，组装前核对编带方向和湿敏等级。"]},
      {id:"delivery",title:"交期与发货",intro:"在样品、小批试产与量产阶段分别确认数量和交货时间。",checks:["询价时注明目标到货日期、收货城市以及是否接受分批。","以销售确认的库存、排期和发运信息跟踪订单。"]},
      {id:"invoice",title:"开票与对账",intro:"报价阶段确认税费口径，订单阶段核对开票和对账信息。",checks:["向负责订单的销售确认发票类型、含税金额和开票时间。","核对抬头、税号及接收方式，并保留采购单号便于对账。"]},
      {id:"faq",title:"常见问题",intro:"选型、资料与采购清单的常见问题。",checks:["搜不到完整料号？先检索系列名，再检查连字符、频率小数点和厂商拼写。","型号没有 PDF？打开原厂型号页，或将完整料号发送给销售索取资料。","如何发送多个型号？在采购清单中调整数量并导出 CSV，作为询价邮件附件。"]}
    ]
  }
};

for (const { id, title, intro, groups } of selectionGroups) {
  if (!sections.products.topics.some(topic => topic.id === id)) {
    sections.products.topics.push({ id, title, intro });
  }
  for (const [key, label, models] of groups) {
    sections.products.topics.push({
      id: id + "-" + key, parent: id, title: label, intro, models,
      actions: [["申请验证样品", "guide.html?section=service&topic=sample"]]
    });
  }
}

for (const [id, title, intro, applications] of applicationGroups) {
  sections.solutions.topics.push({ id, title, intro });
  for (const [key, name, summary, check, family] of applications) {
    const target = sections.products.topics.find(item => item.id === family);
    const actions = target
      ? [["查看" + target.title, "guide.html?section=products&topic=" + family]]
      : [["核对项目文件", "contact.html"]];
    sections.solutions.topics.push({
      id: id + "-" + key, parent: id, title: name, intro: summary, checks: [check], actions
    });
  }
}

sections.service.topics.unshift({
  id: "programming", title: "可编程晶振烧录服务",
  intro: "提交目标频率与电气要求，由芯聚核对可烧录系列、空白器件和适配座，再安排样品确认。",
  checks: [
    "确认配置：提供目标频率及单位、输出制式、供电电压、精度、温区和封装尺寸。",
    "样品验证：核对完整配置记录，在目标板上验证频率、电平、启动时间和使能状态。",
    "批量交付：样品确认后再约定数量、标记、包装和交期，按批次保留烧录配置。"
  ]
});

function nextStep(target) {
  if (!target) return [];
  const destinations = {
    contact: ["联系芯聚", "contact.html"],
    cart: ["打开采购清单", "index.html#purchase-list"],
    catalog: ["进入参数选型", "index.html#catalog"]
  };
  if (destinations[target]) return [destinations[target]];
  if (target.startsWith("brand:")) {
    const brand = target.slice(6);
    return [["浏览 " + brand + " 型号", "index.html?brand=" + encodeURIComponent(brand) + "#catalog"]];
  }
  const [key, id] = target.split("/");
  const section = sections[key];
  const title = id ? section.topics.find(topic => topic.id === id)?.title : section.name;
  return [[title || "查看相关服务", "guide.html?section=" + key + (id ? "&topic=" + id : "")]];
}

// Register all routes before resolving a link to a topic in a later group.
for (const [key, id, title, intro, entries] of libraryGroups) {
  sections[key].topics.push({ id, title, intro });
  for (const [entry, name, summary, check] of entries) {
    sections[key].topics.push({ id: entry, parent: id, title: name, intro: summary, checks: [check] });
  }
}
for (const [key, , , , entries] of libraryGroups) {
  for (const [entry, , , , target] of entries) {
    sections[key].topics.find(topic => topic.id === entry).actions = nextStep(target);
  }
}

const technicalReadingLists = [
  ["structure", "振荡器组成与工作原理", "沿谐振、驱动与输出三级查看器件内部构成。", ["architecture","resonance"]],
  ["fabrication", "制造、密封与封装", "从谐振结构到成品焊盘，核对每个工艺环节对应的原厂文件。", ["process","seal","assembly"]],
  ["compare", "MEMS 与石英器件比较", "从电路连接、抗振、抗扰与温漂评估两种方案。", ["quartz","passive-active","shock","sensitivity","emi"]],
  ["innovation", "精密时钟技术专题", "按系统架构、保持精度和长期老化查阅设计要点。", ["clock-tree","holdover","reliability","timekeeping"]],
  ["configurable", "可编程器件与供货", "将目标配置、样品记录、空白料和量产需求关联起来。", ["small-power","blank","supply","programmer"]],
  ["community", "技术资料与设计问答", "从当前问题进入封装、电气指标、应用笔记和上板验证。", ["glossary","design-faq","app-notes","evaluation"]],
  ["performance", "时钟性能与测量", "先约定量纲、测试条件和积分带宽，再对比两个型号。", ["frequency","noise","output","sensitivity"]]
];
for (const [id,title,intro,ids] of technicalReadingLists) {
  sections.technical.topics.push({
    id, parent: id === "community" || id === "performance" ? "tools" : "principles",
    title, intro, actions: ids.flatMap(key => nextStep("technical/" + key))
  });
}

sections.service.topics.push({
  id: "purchasing-center", parent: "orders", title: "采购工作台",
  intro: "按采购阶段打开本机采购清单、生成询价邮件，或向销售核对已经确认的订单。",
  actions: ["cart","service/quote","service/transit","service/invoice"].flatMap(nextStep)
});
