'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let book, modules, concepts, stories, chapterMap = new Map(), chapterConcepts = new Set(), activeRoute = '', selectedModule = '', graphSerial = 0, sourceRequest = 0;
const scrollPositions = new Map();
const sourceCache = new Map();
const dialog = $('#explanation');
const quizState = {index:0, answers:{}, revealed:new Set()};
let readStories = new Set();
try { const stored = JSON.parse(localStorage.getItem('electricity-reader:read') || '[]'); if (Array.isArray(stored)) readStories = new Set(stored); } catch { /* Optional progress only. */ }

function toast(text) {
  $('#toast').textContent = text; $('#toast').classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => $('#toast').classList.remove('show'), 4000);
}
function showDialog(title, body, kicker = '从这里，再往下一层') {
  $('#dialog-title').textContent = title; $('#dialog-kicker').textContent = kicker;
  $('#dialog-body').innerHTML = body;
  if (!dialog.open) dialog.showModal();
}
window.ReaderUI = {toast, showDialog, esc};
$('#close-dialog').onclick = $('#dialog-done').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  const rect = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
});

function rich(text) {
  return esc(text).replace(/\[\[([a-z-]+)\|([^\]]+)\]\]/g, (_, id, label) => concepts.has(id) ? `<button type="button" class="term" data-concept="${id}" aria-label="解释：${label}">${label}</button>` : label)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}
const conceptLink = (id, kind = '') => `<button type="button" class="chip ${kind}" data-concept="${esc(id)}">${esc(concepts.get(id)?.title || id)}</button>`;
const chips = (ids, kind = '') => `<div class="chips">${ids.map(id => conceptLink(id, kind)).join('')}</div>`;
function coverage(story) {
  return `<div class="coverage-row"><span>主线串起</span>${chips(story.main, 'main')}</div><div class="coverage-row"><span>可选支线</span>${chips(story.extra, 'extra')}</div>`;
}

function graph(story = null, compact = false, overview = false) {
  const serial = 'g' + (++graphSerial), main = new Set(), extra = new Set();
  if (story) {
    story.main.forEach(id => main.add(concepts.get(id).module));
    story.extra.forEach(id => extra.add(concepts.get(id).module));
  }
  const nodes = book.modules.map(m => {
    const type = !story ? '' : main.has(m.id) ? ' main' : extra.has(m.id) ? ' extra' : ' dimmed';
    return `<g class="map-node ${m.color}${type}" data-module="${m.id}" ${story ? `data-story-map="${story.id}"` : ''} role="button" tabindex="0" aria-label="${esc(m.original)}${main.has(m.id) ? '，本篇主线' : extra.has(m.id) ? '，本篇支线' : ''}">
      <rect x="${m.x}" y="${m.y}" width="280" height="110" rx="12"/>
      <text class="map-number" x="${m.x + 17}" y="${m.y + 25}">${m.number}</text>
      <text class="map-title" x="${m.x + 43}" y="${m.y + 28}">${esc(m.title)}</text>
      <text class="map-tags" x="${m.x + 17}" y="${m.y + 59}">${esc(m.tags.join(' · '))}</text>
      <text class="map-original" x="${m.x + 17}" y="${m.y + 88}">${esc(m.original)}</text></g>`;
  }).join('');
  const edges = book.edges.map(edge => `<g class="map-edge ${story && main.has(edge.from) && main.has(edge.to) ? 'active' : ''}"><path d="${edge.path}" marker-end="url(#${serial}-arrow)"/><text x="${edge.lx}" y="${edge.ly}">${esc(edge.label)}</text></g>`).join('');
  return `<div class="graph-card ${compact ? 'compact' : ''}" ${overview ? 'data-overview-map' : ''}>
    <div class="graph-toolbar"><strong>${story ? '同一张总图 · ' + esc(story.subtitle) : '九篇主干 · 概念之间怎样相连'}</strong>
    <div class="graph-legend">${story ? '<span class="legend-item"><i class="dot main"></i>正文涉及</span><span class="legend-item"><i class="dot extra"></i>仅延伸阅读</span><span class="legend-item"><i class="dot"></i>其他分支</span>' : '<span>点节点看概念目录，不在图中展开正文</span>'}</div></div>
    ${story ? `<button class="text-button map-toggle" data-toggle-map aria-expanded="true" aria-controls="${serial}-viewport">收起路线图 ↑</button>` : ''}
    <div class="graph-scroll" id="${serial}-viewport" tabindex="0" aria-label="知识图谱，可横向滚动"><svg class="knowledge-map" viewBox="0 0 1050 625" role="group" aria-label="电力市场九篇知识关系图"><defs><marker id="${serial}-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 8 4 0 8" fill="none" stroke="#a6b798" stroke-width="1.2"/></marker></defs>${edges}${nodes}</svg></div>
    <p class="map-tip">${compact ? '实心与虚线对应上方图例；具体概念见图下标签。' : '这是关系图，不是必须照着走的单行顺序。窄屏可左右滑动。'}</p></div>`;
}
function art(kind) {
  const base = '<rect width="560" height="260" fill="#e9eddf"/><path d="M0 220 140 166 290 224 420 166 560 220V260H0Z" fill="#d4dfc9"/>';
  const drawings = {
    sun: '<circle cx="424" cy="65" r="38" fill="#e9c773"/><path d="m75 139-19 61h167l-19-61Z" fill="#789ba2" stroke="#f0f4e9" stroke-width="4"/><path d="M112 139 102 200m38-61v61m28-61 10 61M65 170h148" stroke="#d7e5df" stroke-width="3"/><path d="M310 204v-66l33 16v-44l42 22V85h18v119Z" fill="#8d9380"/><path d="m270 198 40-119 42 119m-66-44h50m-62 35h72m-68-75h64m-78-26h93" fill="none" stroke="#577c62" stroke-width="4"/><path d="M85 74h170" stroke="#c1cdaf" stroke-dasharray="6 6"/><text x="85" y="63" fill="#798e69" font-size="13">中午 ↓　晚上 ↑</text>',
    grid: '<path d="m95 222 51-180 50 180m-83-107h66m-77 58h88m-99-97h109M135 76l53 97m-33-97-51 97M36 73h70m91 0h103" fill="none" stroke="#557a61" stroke-width="5"/><rect x="314" y="117" width="48" height="112" rx="4" fill="#8a9a7f"/><rect x="371" y="81" width="56" height="148" rx="4" fill="#9da98d"/><rect x="437" y="142" width="66" height="87" rx="4" fill="#7e9479"/><path d="M325 143h25m-25 24h25m-25 24h25m34-83h29m-29 27h29m-29 27h29m-29 27h29m35-23h34m-34 25h34" stroke="#f1db93" stroke-width="5"/><path d="M240 56h49l-24 51h32l-58 73 15-57h-36Z" fill="#d8b56b"/>',
    bridge: '<path d="M250 0q-65 60 1 124t-15 136h115q65-65 5-128T367 0" fill="#c1d6d5"/><path d="M154 146h289v27H154Z" fill="#a8ad90"/><path d="M170 148V93m257 55V93M170 95q128 73 257 0" fill="none" stroke="#668a72" stroke-width="5"/><path d="M62 219v-84h66v84m329 0v-84h66v84" fill="#91a280"/><path d="M63 135 95 105l33 30m329 0 33-30 33 30" fill="#6a8865"/><rect x="76" y="51" width="112" height="32" rx="10" fill="#fff8e1"/><text x="92" y="73" fill="#86905b" font-size="14">河西 · 电多</text><rect x="375" y="51" width="120" height="32" rx="10" fill="#fff8e1"/><text x="390" y="73" fill="#9a8050" font-size="14">河东 · 需要电</text>',
    invoice: '<g transform="rotate(-6 280 130)"><rect x="161" y="24" width="240" height="223" rx="12" fill="#fffcef"/><path d="M186 65h190M186 100h190M186 135h190M186 170h190M186 205h190" stroke="#dce2ce" stroke-width="2"/><path d="M196 65h77m-77 35h98m-98 35h62m-62 35h83" stroke="#8d9c76" stroke-width="7"/><path d="M337 65h25m-25 35h25m-25 35h25m-25 35h25" stroke="#c2a55f" stroke-width="7"/><ellipse cx="343" cy="172" rx="38" ry="17" fill="none" stroke="#b88757" stroke-width="3"/></g><path d="m113 218 27-142 14 3-26 142Z" fill="#8da481"/>',
    photo: '<g transform="rotate(5 280 130)"><rect x="135" y="22" width="291" height="224" fill="#fffdf1"/><rect x="153" y="40" width="255" height="157" fill="#d8d3bc"/><path d="M176 181v-74l43 19v-33l55 33V67h24v114m33 0V91h43v90" fill="#999b87"/><path d="M183 155h179" stroke="#b5b59f" stroke-width="5"/><text x="187" y="224" fill="#a29b78" font-size="14">那时候，我们在同一张照片里</text></g>',
    battery: '<rect x="102" y="53" width="346" height="164" rx="17" fill="#f7f9eb" stroke="#8ca681" stroke-width="4"/><rect x="448" y="99" width="18" height="71" rx="5" fill="#8ca681"/><rect x="121" y="72" width="80" height="126" rx="6" fill="#93b486"/><rect x="214" y="72" width="80" height="126" rx="6" fill="#b6caa2"/><rect x="307" y="72" width="80" height="126" rx="6" fill="#d4debc"/><path d="m294 74-49 73h44l-22 52 68-86h-47Z" fill="#e0bf70"/>',
    carbon: '<path d="M75 221v-80l48 19v-42l57 35V88h23v133Z" fill="#8b9b83"/><path d="M193 74c-33-31 26-26-8-53" fill="none" stroke="#c0c7ae" stroke-width="9" stroke-linecap="round"/><rect x="280" y="36" width="199" height="190" rx="13" fill="#fffbed"/><path d="M309 82h138m-138 30h93m-93 30h129m-129 30h106" stroke="#bcc8a8" stroke-width="5"/><path d="M217 173q-8-73 63-80 11 60-63 80" fill="#8faa7b"/><path d="m205 198 58-82" stroke="#5f835c" stroke-width="3"/>'
  };
  return `<svg viewBox="0 0 560 260" role="img" aria-label="${esc({sun:'晴天里的发电与用电',grid:'电网与亮灯的城市',bridge:'跨河通道连接两个地方',invoice:'一张有多项费用的账单',photo:'旧照片里的发电厂',battery:'电量有限的一组电池',carbon:'电厂与排放记录'}[kind] || '故事插图')}">${base}${drawings[kind] || drawings.sun}</svg>`;
}
function visual(type, sceneId) {
  if (type === 'price') return `<figure class="visual-card"><div class="visual-heading"><span>林迟电脑上的那条线</span><span>故事里的一个晴天</span></div><svg viewBox="0 0 620 260" role="img" aria-label="中午每度负八分钱，晚上每度一元二"><rect x="290" y="20" width="75" height="190" rx="10" fill="#f6ebc8"/><rect x="445" y="20" width="75" height="190" rx="10" fill="#e5ece6"/><path d="M55 185H585M55 30H585M55 107.5H585" stroke="#d7deca" stroke-width="1"/><g fill="#859776" font-size="11"><text x="10" y="34">1.20</text><text x="10" y="111">0.60</text><text x="31" y="189">0</text><text x="55" y="240">0 时</text><text x="303" y="240">12 时</text><text x="484" y="240">20 时</text><text x="556" y="240">24 时</text><text x="57" y="15">元 / 度</text></g><polyline points="55,145 145,130 240,160 298,195.3 350,195.3 405,140 455,70 496.7,30 540,100 585,145" stroke="#537a50" stroke-width="3.5" fill="none" stroke-linejoin="round"/><circle cx="320" cy="195.3" r="4" fill="#bd9658"/><circle cx="496.7" cy="30" r="4" fill="#a4664a"/><text x="284" y="164" font-size="12" fill="#a58648">−0.08</text><text x="473" y="57" font-size="12" fill="#996746">1.20</text></svg><div class="visual-controls" role="group" aria-label="时段切换"><button data-time="noon" aria-pressed="true">☀ 中午</button><button data-time="night" aria-pressed="false">☾ 晚上</button></div><p class="visual-caption" data-chart-caption>小吴看着太阳，林迟看着价格。两个人的心情，并不一样。</p></figure>`;
  if (type === 'bill-mini') return `<div class="visual-card"><div class="visual-heading">那一小时，多出来的一万度电</div><div class="equation"><div><small>按当时的价补购</small><strong>1.20 元 / 度</strong></div><span>→</span><div><small>客户合同里的价</small><strong>0.42 元 / 度</strong></div><p>这一笔：12,000 − 4,200 = <b>7,800 元差额</b></p></div></div>`;
  if (type === 'balance') return `<figure class="visual-card"><div class="visual-heading"><span>只看“多出来的这一点”</span><span>量级示意</span></div><div class="balance-demo"><div><small>原先发用均衡</small><strong>600</strong></div><span>＋</span><div><small>新增用电功率</small><strong data-extra-load>20</strong></div></div><label class="visual-input" for="${sceneId}-range">新增需求（兆瓦）<input id="${sceneId}-range" type="range" min="0" max="50" value="20" data-balance-range></label><p class="visual-caption">还需增加 <span data-balance-answer>20</span> 兆瓦供给，或减少同等用电；怎么补、多久补上，要看设备和运行条件。</p></figure>`;
  if (type === 'bridge') return `<figure class="visual-card"><div class="visual-heading">隔着一条通道，新增供电的选择也可能不同</div>${art('bridge')}<p class="visual-caption">河西还有便宜电　→　通道受限　→　河东需要其他电源</p></figure>`;
  if (type === 'invoice') return `<div class="visual-card"><div class="visual-heading">许老板圈出来的两栏</div><div class="equation"><div><small>用了多少电</small><strong>电量费</strong></div><span>＋</span><div><small>准备多大的能力</small><strong>基本电费</strong></div><p>这家厂还要按适用办法核对其他费用。</p></div><button class="text-button" data-concept="basic">容量和需量有什么区别？ ↗</button></div>`;
  if (type === 'battery') return `<figure class="visual-card"><div class="visual-heading"><span>同一份功率，先分清派谁做什么</span><span>100 兆瓦示意</span></div><div class="balance-demo"><div><small>留给服务的功率</small><strong data-reserved>30</strong></div><span>＋</span><div><small>剩余可分配功率</small><strong data-remaining>70</strong></div></div><label class="visual-input" for="${sceneId}-range">调整预留（兆瓦）<input id="${sceneId}-range" type="range" min="0" max="100" value="30" data-reserve-range></label><p class="visual-caption">不能让同一份能力同时站两个岗。实际还要同时满足电量、响应性能和交易规则。</p></figure>`;
  if (type === 'carbon') return `<div class="visual-card"><div class="visual-heading">林迟在纸上写的小例子</div><div class="equation"><div><small>核查排放</small><strong>100 吨</strong></div><span>−</span><div><small>可用配额</small><strong>90 吨</strong></div><p>暂不计其他调整，这本账还差 <b>10 吨</b>。</p></div></div>`;
  return '';
}
function storyCards() {
  return book.stories.map((story, index) => `<article class="story-card"><a class="story-card-art" href="#read/${story.id}" tabindex="-1" aria-hidden="true">${art(story.art)}</a><div class="story-card-body"><div class="card-meta"><span>故事 ${String(index + 1).padStart(2, '0')} · ${esc(story.subtitle)}</span><span>约 ${story.minutes} 分钟</span></div><h2><a href="#read/${story.id}">${esc(story.title)}</a></h2><p>${esc(story.hook)}</p><div class="card-tags">${[...new Set(story.main.map(id => modules.get(concepts.get(id).module).title))].map(title => `<span>${esc(title)}</span>`).join('')}</div><div class="card-footer"><span>${story.scenes.length} 幕 · ${story.main.length} 个主线概念 <span data-card-read="${story.id}">${readStories.has(story.id) ? '· 已标为读过' : ''}</span></span><a href="#read/${story.id}">走进故事 →</a></div></div></article>`).join('');
}
function renderMapPage() {
  $('#page-map').innerHTML = `<div class="hero-band"><div><p class="eyebrow">先认清全景，不急着把每个词记住</p><h1 id="map-heading">这张网里的事，<br>从<em>一度电</em>慢慢讲起。</h1><p>电怎样送来，谁安排它，价格怎样形成，最后又记在谁的账上。九篇内容在同一张图里，七个故事带你走不同的路线。</p></div><div class="hero-actions"><a class="primary-button" href="#read/sun">先读一个故事 →</a><a class="text-button" href="#stories">看看还有哪些故事 ↗</a></div></div><div class="section-topline"><h2>总体知识图谱</h2><span>9 篇主干 · ${concepts.size} 个入门概念<br>只有节点与关系，不在这里铺开讲解</span></div>${graph(null, false, true)}<div id="map-branch" class="branch-panel"><div class="branch-title"><div><h3>先选一个你关心的地方</h3><p>点图中节点，列出这一支的概念；再由你决定是否展开。</p></div></div><div class="chips">${book.modules.map(m => `<button class="chip" data-overview-module="${m.id}">${m.number} ${esc(m.title)}</button>`).join('')}</div></div><details class="graph-relations"><summary>用文字查看图中连线</summary><ul>${book.edges.map(e => `<li>${esc(modules.get(e.from).title)} → ${esc(e.label)} → ${esc(modules.get(e.to).title)}</li>`).join('')}</ul></details><div class="map-bottom"><p>故事有主线，知识有支线。历史和碳账不需要先背完，才有资格读电价。</p><a href="#stories" class="secondary-button">选择故事 →</a></div>`;
}
function selectMapModule(id) {
  const module = modules.get(id); if (!module) return;
  selectedModule = id;
  $$('.map-node', $('#page-map')).forEach(node => node.classList.toggle('selected', node.dataset.module === id));
  const relevant = [...concepts.values()].filter(c => c.module === id);
  $('#map-branch').innerHTML = `<div class="branch-title"><div><h3>${esc(module.title)}</h3><p>${esc(module.original)} · ${relevant.length} 个概念</p></div>${chapterMap.has(id) ? `<a class="text-button" href="#learn/${id}">进入这一章 ↗</a>` : '<span class="text-button">已并入其他章节</span>'}</div>${chips(relevant.map(c => c.id))}`;
}
function renderStoryPages() {
  $('#story-pages').innerHTML = book.stories.map((story, index) => {
    const next = book.stories[index + 1];
    return `<section id="story-${story.id}" class="page story-page" data-story="${story.id}" hidden aria-labelledby="story-heading-${story.id}"><div class="story-banner"><div><div class="card-meta"><span>故事 ${String(index + 1).padStart(2, '0')}</span><span>约 ${story.minutes} 分钟</span><span>虚构小城纪事</span></div><h1 id="story-heading-${story.id}">${esc(story.title)}</h1><p>${esc(story.hook)}</p></div><div class="story-banner-art">${art(story.art)}</div></div><div class="route-intro"><h2>这一篇，在总图里走哪条路</h2>${graph(story, true)}${coverage(story)}<a class="text-button" href="#${story.scenes[0].id}" data-scene-jump="${story.scenes[0].id}">先不展开，直接读故事 ↓</a></div>${story.scenes.map((scene, si) => `<section class="scene" id="scene-${scene.id}" data-scene="${scene.id}"><div class="scene-heading"><span class="scene-number">${String(si + 1).padStart(2, '0')}</span><h2>${esc(scene.title)}</h2></div><div class="scene-grid"><article class="prose">${scene.paras.map(p => p.startsWith('>') ? `<blockquote>${rich(p.slice(1))}</blockquote>` : `<p>${rich(p)}</p>`).join('')}${visual(scene.visual, scene.id)}${si === story.scenes.length - 1 ? `<details class="scene-supplement"><summary>想多看一层？这篇还有 ${story.extra.length} 条支线，不必现在读。</summary><div>${chips(story.extra)}<a class="text-button" href="#learn/story/${story.id}">按本故事查看全部知识 →</a></div></details>` : ''}</article><aside class="annotation" data-note="${scene.id}" data-note-title="${esc(scene.title)}" data-note-story="${story.id}"></aside></div></section>`).join('')}<div class="story-outro"><h2>走完故事，再回到这张图</h2>${graph(story, true)}${coverage(story)}<div class="outro-paths">${story.main.slice(0, 2).map(id => { const c = concepts.get(id); return `<a class="direction-card" href="#learn/${id}"><span>如果你还想追问</span><h3>${esc(c.title)} →</h3><p>${esc(c.short)}</p></a>`; }).join('')}</div><div class="next-story"><div><small>${next ? '下一段路' : '最后一篇，仍有支线可走'}</small><h3>${esc(next?.title || '回到图谱，挑你想继续的地方')}</h3><a class="text-button" href="${next ? '#read/' + next.id : '#map'}">${next ? '继续读故事 →' : '回到总体图谱 →'}</a></div><button class="finish-button ${readStories.has(story.id) ? 'done' : ''}" data-finish="${story.id}">${readStories.has(story.id) ? '✓ 已标为读过' : '把这篇标为读过'}</button></div></div></section>`;
  }).join('');
}
function followLinks(c) {
  return c.follow.map(target => {
    if (concepts.has(target) && chapterConcepts.has(target)) return conceptLink(target);
    if (chapterMap.has(target)) return `<a class="chip" href="#learn/${target}">${esc(chapterMap.get(target).title)}</a>`;
    return '';
  }).join('');
}
function showConcept(id) {
  const c = concepts.get(id); if (!c) return;
  const deepLink = chapterConcepts.has(id) ? `<a class="dialog-more" href="#learn/${id}">深入阅读这个概念 →</a>` : (chapterMap.has(id) ? `<a class="dialog-more" href="#learn/${id}">去深入阅读这一章 →</a>` : '<span class="dialog-more">这个概念仅保留简释，深入阅读已并入大章节。</span>');
  showDialog(c.title, `<div class="lead-answer">${esc(c.short)}</div><div class="dialog-deep"><p>接下来可以往这些方向走：</p><div class="chips">${followLinks(c)}</div>${deepLink}</div>`, modules.get(c.module)?.original || '');
}
function showModule(id, storyId) {
  const m = modules.get(id), story = stories.get(storyId);
  if (!m) return;
  const main = story ? story.main.filter(c => concepts.get(c).module === id) : [];
  const extra = story ? story.extra.filter(c => concepts.get(c).module === id) : [];
  showDialog(m.title, `${story ? `<p>在《${esc(story.title)}》中：</p>${main.length ? `<p>正文串起</p>${chips(main, 'main')}` : ''}${extra.length ? `<p>可选支线</p>${chips(extra, 'extra')}` : ''}${!main.length && !extra.length ? '<p>这篇没有展开这一支，可以以后单独走。</p>' : ''}` : ''}<details class="dialog-deep"><summary>这一篇的全部概念目录</summary>${chips([...concepts.values()].filter(c => c.module === id).map(c => c.id))}</details><a class="dialog-more" href="#learn/module/${id}">进入这一支的阅读页 →</a>`, m.original);
}
function moduleName(c) { return modules.get(c.module).original; }
const chapterGlossary = {
  '输电电压': '发电厂发电机出口的电压通常较低，要把大量电送到远处，需要先用升压变压器升高到较高的输电电压。输送同样功率时，电压越高，线路电流越小，线路发热损耗（与电流平方成正比）和电压降落越低；但电压等级越高，对绝缘、设备、铁塔和占地要求也越高，所以要逐级升压、再逐级降压。',
  '负荷中心': '用电负荷集中、用电量大的城市群、工业区等地区。发电资源可能远离负荷中心，因此需要长距离输电把电送过去，负荷中心一侧还要有足够的变电、配电和无功支撑能力。',
  '联络线': '连接不同省级或区域电网的输电线路，用来交换电力、互济余缺和提供事故支援。跨省跨区的送受电计划、通道可用容量、两端供需和安全校核都会影响联络线上实际能送多少电。',
  '暂态稳定': '电网受到短路、断线、机组跳闸等大扰动后，各同步发电机能否继续保持同步运行、不失步的能力。如果暂态稳定被破坏，可能出现电压崩溃、频率崩溃甚至解列停电；线路输送限额有时不是由发热决定，而是由暂态稳定和故障后的安全裕度决定。',
  '构网型控制': '让新能源或储能的变流器像同步发电机一样，主动建立并支撑电压和频率，在扰动初期提供虚拟惯量和短时功率支撑。它响应快，但受变流器容量和储能可用电量限制，通常需要预留能量，不能替代全部备用和调频容量。',
  '超短期预测': '对未来几个小时内的负荷或风电、光伏出力进行的滚动预测，常见预测时长约数小时（如未来 0—4 小时），更新频率常见约 15 分钟一次，部分地区或系统可能更快（如 5 分钟）。它主要用于日内调整和实时调度，具体时长、更新周期和误差指标按当地调度与市场规则确定。',
  '出清': '出清是市场按规则把市场主体申报的电量/报价、负荷需求和电网安全约束放在一起计算，确定成交电量、发电安排和各时段价格的过程。电能量出清通常要经过机组组合/经济调度和安全校核；交易结果还要与调度执行衔接，实际偏差进入结算。',
  '支路潮流': '电网中每条线路或变压器上流过的有功/无功功率。每条支路都有热稳定或稳定限额，潮流不能超过限额；调度和出清模型用直流潮流、PTDF（潮流分布系数）等计算各节点注入变化怎样影响各支路潮流，并检查预想故障后的潮流和电压。',
  '影子价格': '某个约束条件稍微放松一单位，系统最优总成本能减少多少。比如某条线路已达容量限额，其容量约束的影子价格就是多放宽1MW输电能力可能节省的系统成本；节点价中的阻塞分量由各线路/断面的影子价格按潮流分布系数叠加而成，它不是电网公司收的过路费。',
  '目录电价': '政府制定的销售电价表，主要面向居民、农业和部分公益性用户，价格相对稳定。随着市场化推进，工商业用户更多走代理购电或市场化零售，目录电价覆盖范围逐步缩小；它和随市场波动的代理购电价不是一回事。',
  '阶梯电价': '对居民等用户按用电量分档定价：用得少按第一档低价，超过档位后边际单价逐档提高。目的是保障基本用电，同时让用电多的高收入家庭多付一些。阶梯电价仍可能低于供电成本，只是部分回收交叉补贴。',
  '力调电费': '按功率因数（力率）是否达标对用户进行奖励或加收的费用。功率因数偏低说明无功补偿不足，会占用电网容量、增加损耗，所以考核标准以下的要加收，高于标准的可以受奖。具体标准按当地规则。',
  '准许收入': '政府核给电网企业的可回收总收入，通常由准许成本、准许收益和价内税金组成，准许收益按有效资产乘以准许收益率计算。准许收入再折算成分电压等级、分用户类别的输配电价；它不是电网企业的实际成本，也不是利润。',
  '覆盖率': '中长期签约电量占实际用电量的比例。只有时段和曲线也对得上，才叫有效覆盖；签了总量但曲线不匹配，偏差仍要在现货市场处理。',
  '基差': '合同价（或合同曲线对应的价格）与参考价、实际结算价之间的差。基差来自时段、曲线、地点和结算口径的错配，中长期合同锁住了价格却不一定锁得住这部分风险。',
  '联合出清': '把电能量和辅助服务放在同一个优化模型里一起出清，兼顾发电和留用备用等需求，理论上更省系统成本。',
  '独立出清': '电能量和辅助服务分开出清，先出清一种再用剩余容量出清另一种；实现简单、出结果快，但可能牺牲部分整体效率。',
  '熔断': '价格或市场运行出现异常时，按事先公开的规则暂停交易、限制报价或宣布事后免责的应急安排。触发条件、处理程序和恢复方式都要在规则里写清楚。',
  '捕获价': '新能源或储能项目实际拿到的加权平均电价，等于各时段收入合计除以发电量。风光大发时段价格往往偏低，所以捕获价通常低于同期市场均价。',
  '批零倒挂': '售电公司批发购电成本高于零售价，卖一度亏一度的情况。多发生在批发价格上涨而零售合同是固定价的时候，所以售电公司要管理价格风险和合同期限匹配。'
};
function richGuide(text) {
  return esc(text)
    .replace(/\[\[([a-z-]+)\|([^\]]+)\]\]/g, (_, id, label) => chapterConcepts.has(id) ? `<a class="term" href="#learn/${id}">${label}</a>` : label)
    .replace(/\{\{([^}]+)\}\}/g, (_, term) => chapterGlossary[term] ? `<button type="button" class="term" data-glossary="${esc(term)}">${esc(term)}</button>` : esc(term))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}
function conceptLinks(ids) {
  return ids.map(id => `<a class="chip" href="#learn/${id}">${esc(concepts.get(id)?.title || id)}</a>`).join('');
}
function chapterHTML(body, chapterId = '') {
  const lines = body.split(/\r?\n/);
  let html = '', listType = '', tableRows = [], formulas = [], h2Count = 0;
  const closeList = () => { if (listType) { html += listType === 'ul' ? '</ul>' : '</ol>'; listType = ''; } };
  const closeTable = () => {
    if (!tableRows.length) return;
    const splitCells = row => {
      const text = row.replace(/^\|/, '').replace(/\|$/, ''); const cells = []; let buffer = '', inLink = false;
      for (let i = 0; i < text.length; i += 1) {
        if (!inLink && text.slice(i, i + 2) === '[[') { inLink = true; buffer += '[['; i += 1; continue; }
        if (inLink && text.slice(i, i + 2) === ']]') { inLink = false; buffer += ']]'; i += 1; continue; }
        if (text[i] === '|' && !inLink) { cells.push(buffer.trim()); buffer = ''; } else buffer += text[i];
      }
      cells.push(buffer.trim()); return cells;
    };
    const rows = tableRows.map(splitCells).filter(cells => !cells.every(cell => /^:?-+:?$/.test(cell)));
    if (rows.length) {
      html += '<div class="table-scroll"><table class="chapter-table"><thead><tr>' + rows[0].map(cell => `<th>${richGuide(cell)}</th>`).join('') + '</tr></thead><tbody>' + rows.slice(1).map(row => '<tr>' + row.map(cell => `<td>${richGuide(cell)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>';
    }
    tableRows = [];
  };
  const closeFormulas = () => {
    if (!formulas.length) return;
    html += '<details class="formula-box"><summary>展开公式与计算</summary><div class="formula-content">' + formulas.map(line => `<p>${richGuide(line)}</p>`).join('') + '</div></details>';
    formulas = [];
  };
  const closeAll = () => { closeList(); closeTable(); closeFormulas(); };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith('|')) { closeList(); closeFormulas(); tableRows.push(line.trim()); continue; }
    closeTable();
    if (line.startsWith('$ ')) { closeList(); formulas.push(line.slice(2)); continue; }
    closeFormulas();
    if (line.startsWith('### ')) { closeList(); html += `<h3>${richGuide(line.slice(4))}</h3>`; }
    else if (line.startsWith('## ')) { closeList(); h2Count += 1; html += `<h2 id="chapter-${chapterId}-sec-${h2Count}">${richGuide(line.slice(3))}</h2>`; }
    else if (line.startsWith('- ')) { if (listType !== 'ul') { closeList(); html += '<ul class="chapter-list">'; listType = 'ul'; } html += `<li>${richGuide(line.slice(2))}</li>`; }
    else if (/^\d+\.\s/.test(line)) { if (listType !== 'ol') { closeList(); html += '<ol class="chapter-steps">'; listType = 'ol'; } html += `<li>${richGuide(line.replace(/^\d+\.\s/, ''))}</li>`; }
    else if (line.startsWith('! ')) { closeList(); html += `<div class="example-box chapter-calc"><span>算一算</span>${richGuide(line.slice(2))}</div>`; }
    else if (line.startsWith('> ')) { closeList(); html += `<blockquote class="chapter-quote">${richGuide(line.slice(2))}</blockquote>`; }
    else if (!line.trim()) closeList();
    else { closeList(); html += `<p>${richGuide(line)}</p>`; }
  }
  closeAll(); return html;
}
function renderChapter(chapterId) {
  const chapter = chapterMap.get(chapterId);
  if (!chapter) return renderNotFound($('#page-learn'));
  const module = modules.get(chapterId), moduleConcepts = (chapter.concepts || []).map(id => concepts.get(id)).filter(Boolean);
  const order = book.chapters || [], index = order.findIndex(c => c.id === chapterId), prev = order[index - 1], next = order[index + 1];
  $('#page-learn').innerHTML = `<div class="scene-grid chapter-layout"><article class="chapter-article"><div class="breadcrumb"><a href="#learn">深入阅读</a><span>／</span><span>${esc(chapter.original)}</span></div><p class="eyebrow">${esc(chapter.original)} · 深入章节</p><h1 id="learn-heading">${esc(chapter.title)}</h1><p class="lead-answer">${esc(chapter.intro)}</p><div class="chapter-body">${chapterHTML(chapter.body, chapterId)}</div><div class="chapter-concepts"><span>想弄懂哪个词，直接点它</span><div class="chips">${conceptLinks(moduleConcepts.map(c => c.id))}</div></div><p class="chapter-tip">表格、流程和折叠公式帮助拆开长内容；带虚线的词可直接进入概念深读页。</p><div class="chapter-nav">${prev ? `<a class="direction-card" href="#learn/${prev.id}"><span>上一篇</span><h3>← ${esc(prev.title)}</h3><p>${esc(prev.subtitle)}</p></a>` : '<span></span>'}${next ? `<a class="direction-card" href="#learn/${next.id}"><span>下一篇</span><h3>${esc(next.title)} →</h3><p>${esc(next.subtitle)}</p></a>` : '<span></span>'}</div></article><aside class="annotation" data-note="chapter-${chapterId}"></aside></div>`;
  window.Annotations?.attach($(`[data-note="chapter-${chapterId}"]`), {id:`chapter-${chapterId}`, title:`深入阅读 · ${chapter.title}`, href:`#learn/${chapterId}`});
}
function renderRetiredConcept(c) {
  $('#page-learn').innerHTML = `<div class="page-heading"><div><p class="eyebrow">概念页已合并</p><h1 id="learn-heading">${esc(c.title)}</h1><p class="page-description">这个概念不再单独设页，相关内容已并入六个深入大章节。可以先看深入阅读目录，或在故事弹窗中查看简释。</p></div><a class="text-button" href="#learn">← 回到深入阅读目录</a></div>`;
}
function renderConceptDeep(conceptId) {
  const c = concepts.get(conceptId); if (!c) return renderNotFound($('#page-learn'));
  if (!chapterConcepts.has(conceptId)) return renderRetiredConcept(c);
  const guide = chapterMap.get(c.module), inMain = book.stories.filter(s => s.main.includes(c.id)), inExtra = book.stories.filter(s => s.extra.includes(c.id));
  $('#page-learn').innerHTML = `<div class="scene-grid"><article class="topic-detail"><div class="breadcrumb"><a href="#learn">深入阅读</a><span>／</span><a href="#learn/${c.module}">${esc(guide?.title || moduleName(c))}</a></div><p class="eyebrow">${esc(moduleName(c))}</p><h1 id="learn-heading">${esc(c.title)}</h1><div class="lead-answer">${esc(c.short)}</div><div class="detail-copy">${c.detail.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div><div class="example-box"><span>一个例子／场景（数字仅作说明）</span>${esc(c.example)}</div>${c.more ? `<details class="deep-more"><summary>再深一层：数字规则、计算口径与公式</summary><div class="detail-copy">${c.more.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div></details>` : ''}<h2 class="detail-subtitle">下一步可以问什么</h2><div class="outro-paths">${c.follow.map(target => { const next = chapterConcepts.has(target) ? concepts.get(target) : null; if (next) return `<a class="direction-card" href="#learn/${next.id}"><span>继续一层</span><h3>${esc(next.title)} →</h3><p>${esc(next.short)}</p></a>`; if (chapterMap.has(target)) return `<a class="direction-card" href="#learn/${target}"><span>换一个分支</span><h3>${esc(chapterMap.get(target).title)} →</h3></a>`; return ''; }).join('')}</div><h2 class="detail-subtitle">在这些故事里遇见它</h2><div class="chips">${inMain.map(s => `<a class="chip main" href="#read/${s.id}">正文 · ${esc(s.title)}</a>`).join('')}${inExtra.map(s => `<a class="chip extra" href="#read/${s.id}">支线 · ${esc(s.title)}</a>`).join('')}</div></article><aside class="annotation" data-note="learn-${c.id}"></aside></div>`;
  window.Annotations?.attach($(`[data-note="learn-${c.id}"]`), {id:`learn-${c.id}`, title:`深入阅读 · ${c.title}`, href:`#learn/${c.id}`});
}
function renderStoryLearn(storyId) {
  const story = stories.get(storyId); if (!story) return renderNotFound($('#page-learn'));
  const mainChapters = [...new Set(story.main.map(id => concepts.get(id).module))].filter(id => chapterMap.has(id));
  const extraChapters = [...new Set(story.extra.map(id => concepts.get(id).module))].filter(id => chapterMap.has(id) && !mainChapters.includes(id));
  $('#page-learn').innerHTML = `<div class="page-heading"><div><p class="eyebrow">回到这一篇的深入阅读</p><h1 id="learn-heading">${esc(story.title)} · 相关章节</h1><p class="page-description">按这篇故事涉及的知识，找到对应的深入阅读章节；进入章节后文中关键词也能点击。</p></div><a class="text-button" href="#read/${story.id}">← 回到故事</a></div><div class="chapter-list">${[...mainChapters, ...extraChapters].map(id => { const c = chapterMap.get(id); const isMain = mainChapters.includes(id); return `<a class="chapter-card" href="#learn/${id}"><div class="card-meta"><span>${esc(modules.get(id).original)}</span><span>${isMain ? '故事正文涉及' : '相关支线'}</span></div><h2>${esc(c.title)}</h2><p>${esc(c.intro)}</p></a>`; }).join('')}</div>`;
}
function renderLearnIndex() {
  $('#page-learn').innerHTML = `<div class="page-heading"><div><p class="eyebrow">把概念放回上下文</p><h1 id="learn-heading">六篇深入大章节</h1><p class="page-description">按技术调度、参与方联动、现货市场、出清优化、电价与收入、碳账六条主线组织，配有表格、流程步骤和可展开公式；关键词可进入概念深读页。</p></div><span class="page-number">↗</span></div><div class="toolbar"><input id="chapter-search" class="search-box" type="search" placeholder="找一章：调度、电价、储能、碳账…" aria-label="搜索章节"></div><div id="chapter-list" class="chapter-list"></div>`;
  const renderList = () => {
    const q = $('#chapter-search').value.trim().toLocaleLowerCase();
    const list = (book.chapters || []).filter(ch => { const cs = [...concepts.values()].filter(c => c.module === ch.id); return !q || [ch.title, ch.subtitle, ch.intro, ch.original, ...cs.map(c => c.title + ' ' + c.short)].join(' ').toLocaleLowerCase().includes(q); });
    $('#chapter-list').innerHTML = list.length ? list.map(ch => { const module = modules.get(ch.id), count = (ch.concepts || []).length; return `<a class="chapter-card" href="#learn/${ch.id}"><div class="card-meta"><span>${module.number} · ${esc(ch.original)}</span><span>${count} 个概念 · 表格/流程/折叠公式</span></div><h2>${esc(ch.title)}</h2><p class="chapter-subtitle">${esc(ch.subtitle)}</p><p>${esc(ch.intro)}</p><span class="chapter-open">开始阅读这一章 →</span></a>`; }).join('') : '<div class="empty-state">没找到相关章节，换个更短的词试试。</div>';
  };
  $('#chapter-search').oninput = renderList; renderList();
}
function renderLearn(parts = []) {
  const first = parts[0] || '';
  if (first === 'module') {
    if (chapterMap.has(parts[1])) renderChapter(parts[1]);
    else renderLearnIndex();
    return null;
  }
  if (first === 'story') { renderStoryLearn(parts[1]); return null; }
  if (chapterMap.has(first)) { renderChapter(first); return null; }
  if (concepts.has(first)) { renderConceptDeep(first); return first; }
  renderLearnIndex(); return null;
}
function saveInterview() {
  try { localStorage.setItem('electricity-interview:v2', JSON.stringify({index:quizState.index, answers:quizState.answers, revealed:[...quizState.revealed]})); } catch { /* Progress is optional. */ }
}
function renderQuiz() {
  const questions = book.questions || [];
  try {
    const old = JSON.parse(localStorage.getItem('electricity-interview:v2') || 'null');
    if (old && Number.isInteger(old.index) && old.index >= 0 && old.index <= questions.length) {
      quizState.index = old.index; quizState.answers = old.answers && typeof old.answers === 'object' ? old.answers : {};
      quizState.revealed = new Set(Array.isArray(old.revealed) ? old.revealed : []);
    }
  } catch { /* Start fresh if saved state is unavailable. */ }
  $('#page-quiz').innerHTML = `<div class="page-heading"><div><p class="eyebrow">像面试一样，一题一题来</p><h1 id="quiz-heading">场景面试</h1><p class="page-description">一次只问一题。先读场景，说出或写下你的判断和理由，再提交对照参考思路、要点和相关概念。不用背标准答案；想不出可以看提示，也可以直接看参考。</p></div><span class="page-number">面</span></div><p class="quiz-summary" id="quiz-summary"></p><div id="quiz-stage"></div>`;
  renderInterviewStage();
}
function renderInterviewStage() {
  const questions = book.questions || [], stage = $('#quiz-stage'), summary = $('#quiz-summary');
  const done = quizState.revealed.size;
  if (quizState.index >= questions.length) {
    summary.textContent = '面试题已过完';
    stage.innerHTML = `<article class="interview-card interview-complete"><p class="quiz-tag">面试结束</p><h2>场景面试都过完了。</h2><p>你一共看了 ${done} / ${questions.length} 道题的参考思路。想继续查漏补缺，可以回到概念页，或者从第一题重新来一遍。</p><div class="interview-actions"><button type="button" class="primary-button quiz-restart">从第一题重新开始</button><a class="text-button" href="#learn">去深入阅读 →</a></div></article>`;
    return;
  }
  const q = questions[quizState.index], revealed = quizState.revealed.has(q.id), answer = quizState.answers[q.id] || '';
  summary.textContent = `第 ${quizState.index + 1} / ${questions.length} 问` + (done ? ` · 已看参考 ${done} 题` : '');
  stage.innerHTML = `<article class="interview-card" data-quiz="${q.id}"><div class="interview-meta"><span>第 ${quizState.index + 1} / ${questions.length} 问</span><span>${esc(q.tag)}</span></div>
    <div class="interviewer"><span class="interviewer-mark" aria-hidden="true">问</span><div class="interviewer-bubble"><span class="interviewer-name">面试官</span><p class="quiz-scenario">${esc(q.scenario)}</p><h2>${esc(q.question)}</h2></div></div>
    <div class="interview-answer"><label for="quiz-answer">先自己答</label><textarea id="quiz-answer" maxlength="5000" placeholder="你会怎么判断？请说说理由和依据…" ${revealed ? 'readonly' : ''}>${esc(answer)}</textarea><small>可以用自己的话回答，写关键判断和理由就行。</small></div>
    <div class="interview-actions" ${revealed ? 'hidden' : ''}><button type="button" class="primary-button quiz-submit">提交回答，看参考思路</button><button type="button" class="text-button quiz-hint-toggle" aria-expanded="false">给一点提示</button><button type="button" class="text-button quiz-skip">想不出，直接看参考</button></div>
    <ul class="quiz-hint" hidden>${q.hints.map(hint => `<li>${esc(hint)}</li>`).join('')}</ul>
    <div class="quiz-feedback" ${revealed ? '' : 'hidden'}>${revealed ? renderInterviewReference(q, answer) : ''}<div class="interview-actions"><button type="button" class="text-button quiz-retry">重答这题</button><button type="button" class="primary-button quiz-next">${quizState.index + 1 < questions.length ? '下一题 →' : '看面试总结 →'}</button></div></div>
  </article>`;
}
function renderInterviewReference(q, answer) {
  const mine = answer.trim() ? `<div class="your-answer"><span>你刚才的回答</span><p>${esc(answer).split(String.fromCharCode(10)).join('<br>')}</p></div>` : '';
  return `${mine}<p class="quiz-result">面试官可能会这样答</p><div class="detail-copy interview-model">${q.sample.split(String.fromCharCode(10,10)).map(paragraph => `<p>${esc(paragraph)}</p>`).join('')}</div><h3 class="interview-subtitle">希望听到的要点</h3><ul class="keypoints">${q.keyPoints.map(point => `<li>${esc(point)}</li>`).join('')}</ul><div class="quiz-concepts"><span>相关概念</span>${q.concepts.map(id => `<a class="chip main" href="#learn/${id}">${esc(concepts.get(id)?.title || id)} →</a>`).join('')}</div>`;
}
function renderNotes() {
  if (!window.Annotations) return;
  const notes = window.Annotations.entries();
  const written = notes.filter(n => n.text.trim());
  $('#page-notes').innerHTML = `<div class="page-heading"><div><p class="eyebrow">问题可以先放着，不用当场全部解决</p><h1 id="notes-heading">我的随手批注</h1><p class="page-description">沿用旧版的五个批注位置，新故事各幕也有独立批注。原来的文字与版本不会因为改版清空。</p></div><button class="secondary-button" data-backup>备份全部批注 ↗</button></div><p class="notes-summary">${written.length} 处写了想法 · 批注文件：批注.md <span id="notes-path"></span></p><div class="notes-list">${written.length ? written.map(n => `<article class="note-preview"><h2>${esc(n.title)}</h2><time>${n.saved ? '已保存' : '草稿尚未写入文件'}${n.updated_at ? ' · ' + esc(new Date(n.updated_at).toLocaleString('zh-CN')) : ''}</time><pre>${esc(n.text)}</pre>${n.href ? `<a href="${esc(n.href)}">${n.id.startsWith('learn-') ? '去对应章节 →' : '回到这里，接着写 →'}</a>` : '<span class="source-file">旧版保留记录</span>'}</article>`).join('') : '<div class="empty-state">还没有批注。读故事时，把不懂的、有趣的或想吐槽的留在每一幕旁边。</div>'}</div>`;
}
function markdownView(text, moduleId) {
  const lines = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').split(/\r?\n/);
  const headings = [], html = []; let inCode = false, code = [], paragraph = [];
  const inline = text => esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  const flush = () => { if (paragraph.length) { html.push('<p>' + inline(paragraph.join(' ')) + '</p>'); paragraph = []; } };
  for (const line of lines) {
    if (line.startsWith('```')) { flush(); if (inCode) { html.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); code = []; } inCode = !inCode; continue; }
    if (inCode) { code.push(line); continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) { flush(); const level = Math.min(4, Math.max(2, heading[1].length)); const id = `src-${moduleId}-${headings.length}`; headings.push({id, title: heading[2].replace(/\*\*/g, '')}); html.push(`<h${level} id="${id}">${inline(heading[2])}</h${level}>`); }
    else if (!line.trim()) flush();
    else if (line.startsWith('|')) { flush(); if (!/^\|?[\s:|\-]+$/.test(line)) html.push('<div class="source-table-row">' + inline(line) + '</div>'); }
    else if (line.startsWith('>')) { flush(); html.push('<blockquote>' + inline(line.replace(/^>\s?/, '')) + '</blockquote>'); }
    else if (/^\s*[-*]\s|^\s*\d+\.\s/.test(line)) { flush(); html.push('<p>' + inline(line) + '</p>'); }
    else if (/^---+$/.test(line.trim())) { flush(); html.push('<hr>'); }
    else paragraph.push(line);
  }
  flush(); if (code.length) html.push('<pre>' + esc(code.join('\n')) + '</pre>');
  return {html: html.join('\n'), headings};
}
async function renderSource(parts) {
  const id = parts[0], m = modules.get(id), wanted = parts.slice(1).join('/');
  const request = ++sourceRequest;
  if (!m) return renderNotFound($('#page-source'));
  $('#page-source').innerHTML = `<div class="page-heading"><div><p class="eyebrow">九篇原文 · 最深一层</p><h1 id="source-heading">${esc(m.original)}</h1><p class="page-description">正在读取本地原文…</p></div></div>`;
  try {
    if (!sourceCache.has(id)) {
      const response = await fetch('/api/source/' + id, {cache:'no-store', signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error('没有读取到原文');
      sourceCache.set(id, await response.json());
    }
    if (request !== sourceRequest || !location.hash.startsWith('#source/' + id)) return;
    const data = sourceCache.get(id), rendered = markdownView(data.text, id);
    $('#page-source').innerHTML = `<div class="breadcrumb"><a href="#learn/module/${id}">回到这一支的辅助阅读</a><span>／</span><a href="#map">总体图谱</a></div><div class="page-heading"><div><p class="eyebrow">原文阅读 · 日期和政策状态保留原文口径</p><h1 id="source-heading">${esc(data.title)}</h1><p class="source-file">knowledge/${esc(data.file)}</p></div></div><details class="source-toc"><summary>展开原文章节目录</summary><div>${rendered.headings.map(h => `<a href="#${h.id}" data-source-heading="${h.id}">${esc(h.title)}</a>`).join('')}</div></details><article class="source-article">${rendered.html}</article>`;
    if (wanted) {
      const normalize = value => value.replace(/[^\p{L}\p{N}]/gu, '').replace(/^\d+/, '');
      const needle = normalize(wanted);
      const match = rendered.headings.find(h => normalize(h.title).includes(needle) || needle.includes(normalize(h.title)));
      requestAnimationFrame(() => {
        if (match) document.getElementById(match.id)?.scrollIntoView({behavior:'instant'});
        else window.scrollTo({top:0,behavior:'instant'});
      });
    }
  } catch {
    if (request !== sourceRequest) return;
    $('#page-source').innerHTML = `<div class="page-heading"><div><h1 id="source-heading">原文暂时没有读到</h1><p class="page-description">静态版不包含原文库，先回到深入阅读章节。</p><p class="source-file">knowledge/${esc(m.source)}</p><a class="text-button" href="#learn/module/${id}">先回到辅助阅读 →</a></div></div>`;
  }
}
function renderNotFound(page) { page.innerHTML = '<div class="empty-state">这条路暂时没有内容。<a href="#map">回到总图 →</a></div>'; }
function rail(page, story) {
  $('#rail-title').innerHTML = page === 'read' ? '跟着他们，<br>走过这张网。' : page === 'learn' || page === 'source' ? '六篇大章节，<br>顺着目录读。' : '先看全景，<br>再走进故事。';
  let html = '';
  if (story) html = `<div class="rail-group-label">${esc(story.title)}</div><div class="rail-links">${story.scenes.map((scene, i) => `<a class="rail-link" href="#read/${story.id}/${scene.id}" data-rail-scene="${scene.id}"><span>${String(i + 1).padStart(2, '0')}</span><div>${esc(scene.title)}</div></a>`).join('')}</div><div class="rail-group-label">继续走</div>`;
  else if (page === 'learn' || page === 'source') {
    const seg = activeRoute.split('/'), key = seg[1] || '';
    let activeChapter = null;
    if (chapterMap.has(key)) activeChapter = key;
    else if (concepts.has(key) && chapterConcepts.has(key)) activeChapter = concepts.get(key).module;
    const chapterLinks = (book.chapters || []).map((ch, i) => `<a class="rail-link ${activeChapter === ch.id ? 'active' : ''}" href="#learn/${ch.id}"><span>${String(i + 1).padStart(2, '0')}</span><div>${esc(ch.title)}<small>${esc(ch.subtitle || '')}</small></div></a>`).join('');
    let sectionLinks = '';
    if (activeChapter && chapterMap.has(activeChapter)) {
      const ch = chapterMap.get(activeChapter);
      const sections = ch.body.split(String.fromCharCode(10)).filter(line => line.trimStart().startsWith('## '));
      if (sections.length) sectionLinks = `<div class="rail-group-label">本章目录</div><div class="rail-links rail-sections">${sections.map((line, i) => `<button type="button" class="rail-link rail-section" data-scroll-section="chapter-${activeChapter}-sec-${i + 1}"><span>${String(i + 1).padStart(2, '0')}</span><div>${esc(line.slice(3))}</div></button>`).join('')}</div>`;
    }
    html = `<div class="rail-group-label">深入阅读 · 六篇大章节</div><div class="rail-links">${chapterLinks}</div>${sectionLinks}<div class="rail-group-label">回到场景</div>`;
  }
  html += `<div class="rail-links">${book.stories.map((s, i) => `<a class="rail-link ${story?.id === s.id ? 'active' : ''}" href="#read/${s.id}"><span>${String(i + 1).padStart(2, '0')}</span><div>${esc(s.title)}<small>${esc(s.subtitle)}</small></div></a>`).join('')}</div><div class="rail-group-label">考考自己</div><div class="rail-links"><a class="rail-link ${page === 'quiz' ? 'active' : ''}" href="#quiz"><span>?</span><div>场景面试<small>自由作答 · 参考思路 · 概念链接</small></div></a></div>`;
  $('#rail-content').innerHTML = html;
}
function parseRoute() {
  let raw = location.hash.slice(1) || 'map';
  try { raw = decodeURIComponent(raw); } catch { raw = 'map'; }
  if (['home','chain'].includes(raw)) raw = 'map';
  const oldScene = book.stories.flatMap(s => s.scenes.map(scene => ({story:s.id, id:scene.id}))).find(s => s.id === raw);
  if (oldScene) raw = `read/${oldScene.story}/${oldScene.id}`;
  const parts = raw.split('/'); return {page: parts[0], args:parts.slice(1), key:raw};
}
function route() {
  if (!book) return;
  if (activeRoute) scrollPositions.set(activeRoute, scrollY);
  if (dialog.open) dialog.close();
  const r = parseRoute(); activeRoute = r.key;
  $$('.page').forEach(page => page.hidden = true);
  let page = r.page, story = null, target, learnTarget = null;
  if (page === 'read') {
    story = stories.get(r.args[0]);
    target = story && document.getElementById('story-' + story.id);
  } else if (page === 'learn') { learnTarget = renderLearn(r.args); target = $('#page-learn'); }
  else if (page === 'quiz') target = $('#page-quiz');
  else if (page === 'source') { renderSource(r.args); target = $('#page-source'); }
  else if (page === 'stories') target = $('#page-stories');
  else { page = 'map'; target = $('#page-map'); }
  if (!target) { page = 'map'; target = $('#page-map'); }
  target.hidden = false;
  rail(page, story);
  $$('.primary-nav a').forEach(a => { if (a.dataset.nav === (page === 'read' ? 'stories' : page === 'source' ? 'learn' : page)) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  document.title = (story?.title || ({map:'总体知识图谱',stories:'故事目录',learn:'深入阅读',quiz:'场景应用题',notes:'我的批注',source:'九篇原文'}[page] || '阅读')) + ' · 电力市场故事屋';
  requestAnimationFrame(() => {
    if (page === 'read' && r.args[1]) document.getElementById('scene-' + r.args[1])?.scrollIntoView({behavior:'instant'});
    else if (page === 'learn' && learnTarget) {
      document.querySelectorAll('.term-focus').forEach(el => el.classList.remove('term-focus'));
      const anchor = document.querySelector(`#page-learn .chapter-body .term[data-concept="${learnTarget}"]`);
      if (anchor) { anchor.classList.add('term-focus'); anchor.scrollIntoView({behavior:'instant', block:'center'}); }
      else window.scrollTo({top: 0, behavior:'instant'});
    } else if (page !== 'source' || !r.args[1]) window.scrollTo({top:scrollPositions.get(r.key) || 0, behavior:'instant'});
    updateProgress();
  });
  $('#main').focus({preventScroll:true});
}
function updateProgress() {
  const r = activeRoute.split('/');
  if (r[0] !== 'read') { $('#progress').style.width = '0'; return; }
  const page = document.getElementById('story-' + r[1]); if (!page || page.hidden) return;
  const top = page.getBoundingClientRect().top + scrollY, total = Math.max(1, page.offsetHeight - innerHeight + 110);
  $('#progress').style.width = Math.max(0, Math.min(100, (scrollY - top + 110) / total * 100)) + '%';
  let current;
  $$('.scene', page).forEach(scene => { if (scene.getBoundingClientRect().top < innerHeight * .45) current = scene.dataset.scene; });
  $$('[data-rail-scene]').forEach(link => link.classList.toggle('active', link.dataset.railScene === current));
}
let framePending = false;
window.addEventListener('scroll', () => { if (!framePending) { framePending = true; requestAnimationFrame(() => {updateProgress(); framePending = false;}); } }, {passive:true});
window.addEventListener('resize', updateProgress);
window.addEventListener('hashchange', route);
document.addEventListener('click', event => {
  const railSection = event.target.closest('[data-scroll-section]');
  if (railSection) { const el = document.getElementById(railSection.dataset.scrollSection); if (el) el.scrollIntoView({behavior:'smooth', block:'start'}); return; }
  if (event.target.closest('.skip-link')) { event.preventDefault(); $('#main').focus({preventScroll:true}); return; }
  const toggleMap = event.target.closest('[data-toggle-map]');
  if (toggleMap) {
    const canvas = document.getElementById(toggleMap.getAttribute('aria-controls'));
    canvas.hidden = !canvas.hidden;
    toggleMap.setAttribute('aria-expanded', String(!canvas.hidden));
    toggleMap.textContent = canvas.hidden ? '展开路线图 ↓' : '收起路线图 ↑';
    return;
  }
  const quizSubmit = event.target.closest('.quiz-submit');
  if (quizSubmit) {
    const q = book.questions[quizState.index], input = $('#quiz-answer'), text = input.value.trim();
    if (!text) { toast('先写下你的判断，或者点“直接看参考”喵'); input.focus(); return; }
    quizState.answers[q.id] = text; quizState.revealed.add(q.id); saveInterview(); renderInterviewStage(); return;
  }
  const quizSkip = event.target.closest('.quiz-skip');
  if (quizSkip) {
    const q = book.questions[quizState.index], input = $('#quiz-answer');
    quizState.answers[q.id] = input.value.trim(); quizState.revealed.add(q.id); saveInterview(); renderInterviewStage(); return;
  }
  const quizHint = event.target.closest('.quiz-hint-toggle');
  if (quizHint) {
    const hint = $('.quiz-hint', quizHint.closest('.interview-card')); hint.hidden = !hint.hidden;
    quizHint.setAttribute('aria-expanded', String(!hint.hidden)); quizHint.textContent = hint.hidden ? '给一点提示' : '收起提示'; return;
  }
  const quizRetry = event.target.closest('.quiz-retry');
  if (quizRetry) { const q = book.questions[quizState.index]; quizState.revealed.delete(q.id); saveInterview(); renderInterviewStage(); return; }
  const quizNext = event.target.closest('.quiz-next');
  if (quizNext) { quizState.index += 1; saveInterview(); renderInterviewStage(); $('#quiz-stage').scrollIntoView({block:'start'}); return; }
  const quizRestart = event.target.closest('.quiz-restart');
  if (quizRestart) { quizState.index = 0; quizState.answers = {}; quizState.revealed = new Set(); saveInterview(); renderInterviewStage(); return; }
  const glossaryButton = event.target.closest('[data-glossary]');
  if (glossaryButton) { const term = glossaryButton.dataset.glossary; if (chapterGlossary[term]) showDialog(term, `<div class="lead-answer">${esc(chapterGlossary[term])}</div>`, '本章词语解释'); return; }
  const concept = event.target.closest('[data-concept]');
  if (concept) { showConcept(concept.dataset.concept); return; }
  const module = event.target.closest('[data-module]');
  if (module) { module.closest('[data-overview-map]') ? selectMapModule(module.dataset.module) : showModule(module.dataset.module, module.dataset.storyMap); return; }
  const overviewModule = event.target.closest('[data-overview-module]');
  if (overviewModule) { selectMapModule(overviewModule.dataset.overviewModule); return; }
  const jump = event.target.closest('[data-scene-jump]');
  if (jump) { event.preventDefault(); document.getElementById('scene-' + jump.dataset.sceneJump)?.scrollIntoView(); return; }
  const sourceHeading = event.target.closest('[data-source-heading]');
  if (sourceHeading) { event.preventDefault(); document.getElementById(sourceHeading.dataset.sourceHeading)?.scrollIntoView(); return; }
  const finish = event.target.closest('[data-finish]');
  if (finish) {
    const id = finish.dataset.finish;
    readStories.has(id) ? readStories.delete(id) : readStories.add(id);
    try { localStorage.setItem('electricity-reader:read', JSON.stringify([...readStories])); } catch { toast('阅读标记只在当前页面保留'); }
    finish.classList.toggle('done', readStories.has(id)); finish.textContent = readStories.has(id) ? '✓ 已标为读过' : '把这篇标为读过';
    $$(`[data-card-read="${id}"]`).forEach(e => e.textContent = readStories.has(id) ? '· 已标为读过' : '');
    return;
  }
  const time = event.target.closest('[data-time]');
  if (time) {
    const figure = time.closest('figure'); $$('[data-time]', figure).forEach(b => b.setAttribute('aria-pressed', String(b === time)));
    $('[data-chart-caption]', figure).textContent = time.dataset.time === 'noon' ? '小吴看着太阳，林迟看着价格。两个人的心情，并不一样。' : '太阳下山，灯亮起来。林迟又打开了客户那份临时加班安排。'; return;
  }
  if (event.target.closest('[data-backup]')) window.Annotations?.backup();
  if (event.target.closest('#dialog-body a[href^="#"]') && dialog.open) dialog.close();
});
document.addEventListener('keydown', event => {
  const node = event.target.closest('.map-node');
  if (node && ['Enter',' '].includes(event.key)) { event.preventDefault(); node.dispatchEvent(new MouseEvent('click',{bubbles:true})); }
});
document.addEventListener('input', event => {
  if (event.target.matches('#quiz-answer') && book.questions[quizState.index]) { quizState.answers[book.questions[quizState.index].id] = event.target.value; saveInterview(); }
  if (event.target.matches('[data-balance-range]')) {
    const figure = event.target.closest('figure'); $('[data-extra-load]',figure).textContent = event.target.value; $('[data-balance-answer]',figure).textContent = event.target.value;
  }
  if (event.target.matches('[data-reserve-range]')) {
    const figure = event.target.closest('figure'); $('[data-reserved]',figure).textContent = event.target.value; $('[data-remaining]',figure).textContent = 100 - Number(event.target.value);
  }
});
$('#help').onclick = () => showDialog('在一张图和几个故事之间来回走', '<p>总览只画关系。故事开头和结尾会出现同一张图，实心节点是正文涉及，虚线节点是可选支线；两种内容不混算。</p><p>故事里带虚线的词可先弹窗看简释；深入阅读采用“短导览 + 关键词直链”，导览里点带虚线的词会直接进入概念深读页，不再套弹窗。每章还有表格、流程和折叠公式。</p><p>顶部的“应用题”是场景面试：一次一题，先自己作答，再看参考思路和概念链接。</p><p>这是公开的静态阅读版：没有本地批注，也不会上传任何内容；答题草稿和“读过”标记只存在你自己的浏览器里。</p>', '怎么读，由你决定');
async function boot() {
  try {
    const responses = await Promise.all(['knowledge.json','stories.json','quiz.json','chapters.json'].map(name => fetch(name, {cache:'no-cache',signal:AbortSignal.timeout(15000)})));
    if (responses.some(r => !r.ok)) throw new Error('内容文件缺失');
    const [knowledge, narrative, quiz, chapters] = await Promise.all(responses.map(r => r.json()));
    if (!Array.isArray(quiz.questions) || !Array.isArray(chapters.chapters)) throw new Error('题库或深入阅读章节缺失');
    book = {...knowledge, ...narrative, ...quiz, ...chapters};
    chapterMap = new Map(book.chapters.map(c => [c.id, c]));
    chapterConcepts = new Set(book.chapters.flatMap(c => c.concepts || []));
    book.modules.sort((a,b) => Number(a.number) - Number(b.number));
    modules = new Map(book.modules.map(m => [m.id,m])); concepts = new Map(book.concepts.map(c => [c.id,c])); stories = new Map(book.stories.map(s => [s.id,s]));
    renderMapPage();
    $('#page-stories').innerHTML = `<div class="page-heading"><div><p class="eyebrow">不用让一个故事背完所有知识</p><h1 id="stories-heading">七段日常，走过同一张网。</h1><p class="page-description">先跟林迟过一个晴天。想看运行、价格、账单、历史或碳账，再换一位主角继续走。</p></div><span class="page-number">07</span></div><div class="story-grid">${storyCards()}</div>`;
    renderStoryPages();
    renderQuiz();
    $('#loading').hidden = true;
    route();
  } catch {
    $('#loading').innerHTML = '<span class="loader-mark">ϟ</span><h1>内容没有加载成功</h1><p>请刷新页面重试；如果仍然不行，检查同目录下的 json 文件是否齐全。</p>';
  }
}
boot();
