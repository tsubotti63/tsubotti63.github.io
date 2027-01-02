function createJourneyRunning(root, data, api) {
  const mount = root.querySelector('#nj-running-mount');
  const esc = api.escape;
  const shoes = Array.isArray(data.shoes) ? data.shoes : [];
  const maps = Array.isArray(data.maps) ? data.maps : [];
  const shoeById = new Map(shoes.map((shoe) => [shoe.id, shoe]));
  const originalOrder = new Map(shoes.map((shoe, index) => [shoe.id, index]));
  const labels = data.labels || {};
  const usageLabels = labels.usage || {};
  const sortLabels = labels.sort || {};
  const copy = data.copy || {};
  let controlsOpen = false;
  const state = { usage: new Set(), sort: 'default', mode: maps[0] ? maps[0].id : '', selected: null, route: { page: 'gallery' }, tooltipId: null, pinned: false, detailReturnScroll: null };
  let tooltipHideTimer = null;
  let tooltipSwitchTimer = null;
  let detailReturnScrollTimer = null;
  let mapFrame = 0;
  let tooltipOpenFrame = 0;
  let tooltipInteractionFrame = 0;
  let mapResizeFrame = 0;
  let suppressTooltipFocus = false;
  let suppressAutomaticTooltip = false;
  let suppressRestoredTooltip = false;
  let mapSelectionWasMobile = false;
  let responsiveMapFocus = null;
  const mapPairQuery = window.matchMedia ? window.matchMedia('(min-width: 2800px)') : null;
  let mapPane = null;
  let tooltipPane = null;

  function number(value, digits = 1) {
    return Number.isFinite(value) ? new Intl.NumberFormat('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value) : '記録なし';
  }
  function dateLabel(value) {
    if (!value) return '記録なし';
    const parts = String(value).split('-');
    return parts.length === 3 ? parts.join('-') : String(value);
  }
  function dateText(value) {
    const parts = String(value).split('-').map(Number);
    return `${parts[0]}年${parts[1]}月${parts[2]}日`;
  }
  const recordedThrough = shoes.map((shoe) => shoe.lastDate).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date || '')).sort().at(-1) || '';
  const profileThrough = '2026-07-12';
  const revisedProfileThrough = { 'shoe-01': '2026-12-31', 'shoe-03': '2026-12-31', 'shoe-04': '2026-12-31', 'shoe-10': '2026-12-31', 'shoe-25': '2026-12-31' };
  function paceLabel(seconds) {
    if (!Number.isFinite(seconds)) return '記録なし';
    const rounded = Math.round(seconds);
    return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}/km`;
  }
  function durationLabel(seconds) {
    if (!Number.isFinite(seconds)) return '記録なし';
    const rounded = Math.round(seconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const remainder = String(rounded % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
  }
  function kmLabel(value, unit) {
    return Number.isFinite(value) ? number(value) + unit : '記録なし';
  }
  function stepsLabel(value) {
    return Number.isFinite(value) ? `${number(value * 2, 0)} 歩/分` : '記録なし';
  }
  function stepsNote(text) {
    return String(text || '').replace('Garminの記録値をstrides/minで', 'Garminの記録値を、1分あたりの歩数に直して');
  }
  function countLabel(value) {
    return Number.isFinite(value) ? `${value}回` : '記録なし';
  }
  function hoursLabel(seconds) {
    if (!Number.isFinite(seconds)) return '記録なし';
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `${minutes}分` : `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
  }
  function publicLabel(value) {
    return String(value).replaceAll('POINT/RACE実効', 'POINT / RACE 実効').replaceAll('POINT/RACE', 'POINT / RACE');
  }
  function pbLabel(value) {
    return String(value).replace(/^(フル|ハーフ|10km|5km)\s*PB$/, '$1 PB');
  }
  function raceLabel(value) {
    return value ? String(value).replace(/ (?=20\d\d$)/, '') : '大会名の記録なし';
  }
  function photo(shoe, className, lazy = true, size) {
    const source = shoe && api.image(shoe.id, size);
    const responsive = shoe && size !== 'small' && size !== 'detail' && api.imageSet?.(shoe.id);
    const srcset = responsive ? ` srcset="${esc(responsive.srcset)}" sizes="${esc(className === 'nj-map-card-photo' ? '64px' : responsive.sizes)}"` : '';
    return typeof source === 'string' && source
      ? `<img class="${className}" src="${esc(source)}"${srcset} alt="${esc(shoe.imageAlt || shoe.name)}" loading="${lazy ? 'lazy' : 'eager'}" decoding="async">`
      : `<span class="${className} nj-photo-unavailable">写真の記録なし</span>`;
  }
  function routeLink(page, text, shoeId, className = 'nj-running-link') {
    const target = {page,usage:Array.from(state.usage),sort:state.sort};
    if (shoeId) target.shoeId = shoeId;
    if (page === 'map') { target.mode = state.mode; target.mapShoe = state.route.mapShoe; }
    if (page === 'shoe') { target.from = state.route.page === 'map' || state.route.page === 'shoe' && state.route.from === 'map' ? 'map' : 'gallery'; target.mode = state.mode; }
    const current = className.split(/\s+/).includes('nj-current-tab') ? ' aria-current="page"' : '';
    return `<a class="${className}" href="${esc(api.href(target))}" data-nj-to="${page}"${shoeId ? ` data-nj-shoe="${esc(shoeId)}"` : ''}${current}>${text}</a>`;
  }
  function tagsByCount(shoe) {
    const usage = shoe.usageContext || {}, counts = { LONG: usage.long?.count, TRAIL: usage.trail?.activityCount };
    (Array.isArray(shoe.usageBreakdown) ? shoe.usageBreakdown : []).forEach((row) => { counts[row.category] = row.count; });
    return [...(shoe.usageTags || [])].sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
  }
  function tags(shoe) {
    return `<ul class="nj-shoe-tags" aria-label="用途">${tagsByCount(shoe).map((tag) => `<li>${esc(usageLabels[tag] || tag)}</li>`).join('')}</ul>`;
  }
  function pbBadges(shoe) {
    return shoe.pb && shoe.pb.length ? `<ul class="nj-pb-list" aria-label="自己ベスト">${shoe.pb.map((record) => `<li>${esc(pbLabel((labels.pb || {})[record.label] || record.label))}</li>`).join('')}</ul>` : '';
  }
  function fact(label, value, className = '') {
    return `<div${className ? ` class="${className}"` : ''}><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
  }
  function heading(title, description = '', titleHtml = esc(title)) {
    return `<header class="nj-running-heading"><div><span class="nj-running-eyebrow">01 / RUNNING / SHOES MUSEUM</span><h1>${titleHtml}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div></header>`;
  }
  function pageNav(page) {
    return `<div class="nj-museum-navigation"><p>2つの見方から選ぶ</p><nav class="nj-running-nav" aria-label="Running 内のページ">${routeLink('gallery', '<span>49足の一覧</span><small>写真と走行記録から探す</small>', null, 'nj-running-tab' + (page === 'gallery' ? ' nj-current-tab' : ''))}${routeLink('map', '<span>シューズマップ</span><small>用途別に位置関係を見る</small>', null, 'nj-running-tab' + (page === 'map' ? ' nj-current-tab' : ''))}</nav></div>`;
  }
  function shoesInTitle(title) {
    const cut = String(title).indexOf('｜');
    if (cut < 0) return [];
    let head = halfWidth(String(title).slice(0, cut)).toLowerCase();
    const isWord = (character) => Boolean(character) && /[a-z0-9%]/.test(character);
    const found = [];
    titleNames.forEach(({ id, patterns }) => patterns.some((pattern) => {
      for (const hit of head.matchAll(pattern)) {
        const rest = head.slice(hit.index + hit[0].length);
        if (isWord(head[hit.index - 1]) || isWord(rest[0]) || /^\s+[a-z0-9]/.test(rest)) continue;
        if (/\d$/.test(hit[0]) && /^(?:\.\d|,\d{3}|[足本年月日時分秒週回度番位人枚個台倍種色点段冊件選割連万千百つ]|[かカヵヶケ箇][月所]|キロ)/.test(rest)) continue;
        head = head.slice(0, hit.index) + ' '.repeat(hit[0].length) + rest;
        found.push(id);
        return true;
      }
      return false;
    }));
    return found;
  }
  function halfWidth(text) { return text.replace(/[™®]/g, '').replace(/[！-～]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0xFEE0)); }
  const otherNames = { 'shoe-48': ['LightSpray Cloudmonster 3 Hyper'], 'shoe-06': ['Deviate NITRO Elite 4', 'DIVIATE NITRO ELITE4'], 'shoe-09': ['Deviate NITRO Elite 3', 'DIVIATE NITRO ELITE3'] };
  const titleNames = [...shoes].sort((a, b) => b.name.length - a.name.length).map((shoe) => ({ id: shoe.id, patterns: [shoe.name, shoe.name.replace(/^\S+\s+/, ''), ...(otherNames[shoe.id] || [])].map((name) => {
    const parts = halfWidth(name).match(/\d+(?:\.\d+)?|[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[^\sA-Za-z\d]+/g).map((part) => part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(parts.reduce((text, part) => `${text}${/\d$/.test(text) && /^\d/.test(part) ? '\\s+' : '\\s*'}${part}`), 'g');
  }) }));
  function shoeArticles(shoe) {
    const articles = (api.runningArticles || []).filter((article) => shoesInTitle(article.title).includes(shoe.id));
    if (!articles.length) return '';
    const items = articles.map((article) => `<li><a href="${esc(article.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(article.title.slice(article.title.indexOf('｜') + 1).trim())}&nbsp;<i aria-hidden="true">↗</i></span><small>note・<time datetime="${esc(article.date)}">${esc(article.date)}</time></small></a></li>`);
    return `<div class="nj-detail-articles"><p>この靴の記事</p><ul>${items.join('')}</ul></div>`;
  }
  function neighborNav(shoe, backTo) {
    const byStart = [...shoes].sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
    const index = byStart.findIndex((item) => item.id === shoe.id);
    const newer = byStart[index - 1], older = byStart[index + 1];
    if (!newer && !older) return '';
    const link = (item, label, cls) => item ? routeLink('shoe', `<small>${label}</small><span>${markerNameHtml(item.name)}</span>`, item.id, `nj-shoe-neighbor ${cls}`) : '<span class="nj-shoe-neighbor-empty" aria-hidden="true"></span>';
    const place = `${index + 1} / ${byStart.length}足`;
    const list = `<button type="button" class="nj-shoe-neighbor nj-shoe-neighbor-list" data-nj-back="end" aria-label="${esc(backTo.label)}（いまは、開始日の新しい順で ${byStart.length}足中 ${index + 1}足目）"><small>${place}</small><span>${esc(backTo.short)}</span></button>`;
    return `<nav class="nj-shoe-neighbors" aria-label="前後の靴と一覧">${link(newer, '← ひとつ新しい靴', 'nj-shoe-neighbor-newer')}${list}${link(older, 'ひとつ古い靴 →', 'nj-shoe-neighbor-older')}</nav>`;
  }
  function crossDiscovery() {
    return `<div class="nj-next-pair"><aside class="nj-cross-link" aria-labelledby="nj-running-also-notes"><a href="/running/notes" data-nj-route="notes" aria-labelledby="nj-running-also-notes"><span>ALSO IN RUNNING</span><h2 id="nj-running-also-notes">Running Notesも見る</h2><p>靴を履いて走った日々を、サブ3への挑戦をnoteに書いた記事でたどれます。</p></a></aside><aside class="nj-cross-link" aria-labelledby="nj-running-next-world"><a href="/development" data-nj-route="development" aria-labelledby="nj-running-next-world"><span>NEXT WORLD</span><h2 id="nj-running-next-world">Developmentも見る</h2><p>Shoes Museumの背景にある、Garminデータの整え方とAI協働の記録をたどれます。</p></a></aside></div>`;
  }
  function compareNullable(a, b, direction) {
    const av = Number.isFinite(a) ? a : null;
    const bv = Number.isFinite(b) ? b : null;
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return direction === 'desc' ? bv - av : av - bv;
  }
  function sortedShoes() {
    return shoes.filter((shoe) => !state.usage.size || (shoe.usageTags || []).some((tag) => state.usage.has(tag))).sort((a, b) => {
      let result = 0;
      if (state.sort === 'default') result = String(b.startDate || '').localeCompare(String(a.startDate || ''));
      if (state.sort === 'first-use-asc') result = String(a.startDate || '').localeCompare(String(b.startDate || ''));
      if (state.sort === 'name-asc') result = a.name.localeCompare(b.name, 'ja');
      if (state.sort === 'total-distance-desc') result = compareNullable(a.totalKm, b.totalKm, 'desc');
      if (state.sort === 'pace-asc') result = compareNullable(a.paceAllSeconds, b.paceAllSeconds, 'asc');
      if (state.sort === 'point-race-pace-asc') result = compareNullable(a.pacePointSeconds, b.pacePointSeconds, 'asc');
      if (state.sort === 'average-distance-desc') result = compareNullable(a.avgKm, b.avgKm, 'desc');
      return result || originalOrder.get(a.id) - originalOrder.get(b.id);
    });
  }
  function hasPointPace(shoe) { return Boolean(shoe.pacePoint) && shoe.pacePoint !== '該当記録なし'; }
  const sortedFacts = {
    'first-use-asc': (shoe) => ['開始日', dateLabel(shoe.startDate)],
    'pace-asc': (shoe) => ['平均ペース', paceLabel(shoe.paceAllSeconds)],
    'point-race-pace-asc': (shoe) => ['POINT / RACE', hasPointPace(shoe) ? shoe.pacePoint : '記録なし'],
    'average-distance-desc': (shoe) => ['平均距離', kmLabel(shoe.avgKm, ' km/回')]
  };
  function sortedFact(shoe) {
    const found = sortedFacts[state.sort]?.(shoe);
    return found ? `<li class="nj-card-sorted"><span>${esc(found[0])}</span>${esc(found[1])}</li>` : '';
  }
  function galleryCard(shoe, index) {
    const content = `<span class="nj-shoe-photo-wrap">${photo(shoe, 'nj-shoe-thumb', index >= 3)}</span><div class="nj-shoe-card-copy"><div class="nj-shoe-title-row"><h3>${markerNameHtml(shoe.name)}</h3>${pbBadges(shoe)}</div><ul class="nj-card-facts"><li><span>総距離</span>${esc(kmLabel(shoe.totalKm, ' km'))}</li><li><span>ラン回数</span>${esc(countLabel(shoe.runCount))}</li><li><span>平均距離</span>${esc(kmLabel(shoe.avgKm, ' km/回'))}</li><li><span>開始日</span>${esc(dateLabel(shoe.startDate))}</li>${sortedFact(shoe)}</ul><dl class="nj-pace-comparison" aria-label="ペースの比較">${fact('全RUNNING平均ペース', paceLabel(shoe.paceAllSeconds))}${hasPointPace(shoe) ? fact('POINT / RACE 実効ペース', shoe.pacePoint) : ''}</dl>${tags(shoe)}<p class="nj-card-destination">詳しく見る</p></div>`;
    return `<article class="nj-shoe-card" data-shoe-id="${esc(shoe.id)}">${routeLink('shoe', content, shoe.id, 'nj-shoe-card-link')}</article>`;
  }
  function usageNote() {
    const untagged = shoes.filter((shoe) => !(shoe.usageTags || []).length);
    if (!untagged.length) return '';
    return `<p class="nj-gallery-note">用途タグ未設定のシューズが${untagged.length}足あります${untagged.every((shoe) => shoe.runCount === 1) ? '（いずれも走行記録は1回）' : ''}。用途で絞り込むと表示対象外になります。</p>`;
  }
  function renderGallery() {
    const filtered = sortedShoes();
    const paceSortNote = '全RUNNING平均ペースと平均距離は全記録、POINT / RACE 実効ペースは判別済みの疾走区間とテンポ走・レースの記録を使用します。該当記録のないシューズは、POINT / RACE 実効ペース順の末尾に表示します。';
    const active = Array.from(state.usage).map((tag) => usageLabels[tag]).join(' または ');
    const sortPhrase = publicLabel(sortLabels[state.sort]).replace(' — ', 'の');
    const status = state.usage.size ? `${shoes.length}足中 ${filtered.length}足を表示（用途：${active}・${sortPhrase}）` : `${filtered.length}足を表示（絞り込みなし・${sortPhrase}）`;
    mount.innerHTML = `<section class="nj-running-page nj-gallery-page">${heading('Shoes Museum', copy.galleryIntro)}${pageNav('gallery')}<div class="nj-running-book nj-gallery-book"><div class="nj-running-rings" aria-hidden="true"><i></i><i></i><i></i><i></i></div><details class="nj-controls-fold" data-nj-controls${controlsOpen || !window.matchMedia('(max-width: 760px)').matches ? ' open' : ''}><summary><span>絞り込み・並べ替え</span><small><span>${esc(state.usage.size ? `用途：${active}（${filtered.length}足）` : '49足すべて')}・</span><span>${esc(publicLabel(sortLabels[state.sort]))}</span></small></summary><div class="nj-gallery-controls"><fieldset class="nj-usage-filter"><legend>用途で絞り込む（複数選択時はいずれかに一致）</legend><div class="nj-usage-options">${Object.entries(usageLabels).map(([tag, label]) => `<label><input type="checkbox" data-nj-usage="${esc(tag)}" value="${esc(tag)}"${state.usage.has(tag) ? ' checked' : ''}> ${esc(label)}</label>`).join('')}</div>${usageNote()}<details class="nj-usage-legend"><summary>用途タグについて</summary><p>${esc(copy.longTag || '')}</p></details></fieldset><div class="nj-sort-control"><label class="nj-sort-label">並べ替え<select data-nj-sort>${Object.entries(sortLabels).map(([value, label]) => `<option value="${esc(value)}"${state.sort === value ? ' selected' : ''}>${esc(publicLabel(label))}</option>`).join('')}</select></label><p class="nj-gallery-note nj-pace-sort-note">${esc(paceSortNote)}</p></div></div></details><div class="nj-active-filters">${state.usage.size ? Array.from(state.usage).map((tag) => `<button type="button" data-nj-remove-usage="${esc(tag)}">${esc(usageLabels[tag])}を解除</button>`).join('') + '<button type="button" data-nj-reset>条件をリセット</button>' : ''}</div><div class="nj-gallery-status"><p class="nj-gallery-index" role="status" aria-live="polite">${esc(status)}</p>${recordedThrough ? `<p class="nj-gallery-through">走行記録は ${esc(dateLabel(recordedThrough))} まで</p>` : ''}</div>${filtered.length ? '<h2 class="nj-visually-hidden">シューズの一覧</h2>' : ''}<div class="nj-shoe-grid">${filtered.map(galleryCard).join('')}</div>${filtered.length ? '' : `<div class="nj-running-empty"><h2>条件に合うシューズがありません</h2><p>選択中: ${esc(active)}</p><button type="button" data-nj-reset>条件をリセット</button></div>`}</div>${crossDiscovery()}<button type="button" class="nj-to-top" data-nj-top>↑ 上へ</button></section>`;
    syncToTop();
  }
  function profilesOf(shoe) { return shoe.dataProfile && Array.isArray(shoe.dataProfile.profiles) ? shoe.dataProfile.profiles : []; }
  function hasProfiles(shoe) { return profilesOf(shoe).length > 0; }
  function paceMethodNote(shoe) {
    const note = String(shoe.pacePointNote || '');
    const item = maps.find((mode) => mode.domain === 'point-race' && mode.metric === 'pace-distance')?.items.find((entry) => entry.id === shoe.id);
    if (!item) return note;
    const counts = [['TEMPO',item.tempoCount],['RACE',item.raceCount]].filter(([,count]) => count > 0).map(([name,count]) => `${name} ${count}件`).join('・');
    return counts ? note.replace('TEMPO・RACEの記録', `${counts}の記録`) : note.replace('件と、TEMPO・RACEの記録で', '件の記録で');
  }
  function jogPace(shoe) { return maps.find((mode) => mode.domain === 'jog' && mode.metric === 'pace-distance')?.items.find((item) => item.id === shoe.id)?.pace || ''; }
  function detailAbout(shoe, hasImpression) {
    const sentences = String(copy.detailAbout || '').match(/[^。]+。/g) || [];
    const shown = sentences.filter((sentence) => {
      if (sentence.startsWith('「履いた感想」')) return hasImpression;
      if (sentence.startsWith('「実走データの傾向」')) return hasProfiles(shoe);
      if (sentence.startsWith('POINT / RACE') || sentence.startsWith('判別できないINTERVAL')) return hasPointPace(shoe);
      return true;
    }).map((sentence) => sentence.startsWith('全RUNNING平均ペース') && jogPace(shoe) ? `${sentence}JOG 平均ペースは、ジョグの記録だけの平均で、シューズマップのJOGと同じ数字です。` : sentence);
    return stepsNote(shown.join('')) + (recordedThrough ? `Garminの記録は、${dateText(recordedThrough)}までのものです。` : '');
  }
  function profileMarkup(shoe) {
    const profiles = profilesOf(shoe);
    return profiles.length ? profiles.map((profile) => `<div class="nj-profile-entry"><p class="nj-profile-domain">${esc((labels.profile || {})[profile.domain] || profile.domain)}</p><p class="nj-source-paragraph">${esc(profile.text)}</p></div>`).join('') : `<div class="nj-profile-entry nj-pending-state"><p>${esc(copy.profilePending)}</p></div>`;
  }
  const usageBreakdownLabels = { JOG: 'ジョグ', INTERVAL: 'インターバル', TEMPO: 'テンポ走（ペース走・ビルドアップなど）', RACE: 'レース', UNCLASSIFIED: 'その他（名前で種類を分けられないラン）', WARMUP_COOLDOWN: 'アップ・ダウン' };
  function usageMarkup(shoe) {
    const rows = Array.isArray(shoe.usageBreakdown) ? shoe.usageBreakdown : [];
    if (!rows.length) return '';
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const items = rows.map((row) => `<li><span class="nj-usage-label">${esc(usageBreakdownLabels[row.category] || row.category)}</span><span class="nj-usage-value">${esc(row.count)}回（${esc(Math.round(row.count / total * 100))}%）・${esc(number(row.distanceKm))} km</span></li>`).join('');
    const context = shoe.usageContext || {};
    const overlaps = [['20km以上のラン',context.long?.count],['トレイル',context.trail?.activityCount]].filter(([,count]) => count > 0).map(([name,count]) => `${name}：${count}回`).join('・');
    const overlapNote = overlaps ? `<p class="nj-record-disclaimer">うち${esc(overlaps)}（上の用途と重なって数えています）</p>` : '';
    return `<section class="nj-record-section"><h2>用途の内訳</h2><ul class="nj-usage-list">${items}</ul>${overlapNote}<p class="nj-record-disclaimer">Garminの活動の名前で分けています。${rows.some((row) => row.category === 'WARMUP_COOLDOWN') ? 'アップ・ダウンは本練習の前後のジョグです。' : ''}</p></section>`;
  }
  function contextMarkup(shoe) {
    const entries = [];
    (shoe.pb || []).forEach((record) => entries.push(`<li><strong>${esc(pbLabel((labels.pb || {})[record.label] || record.label))}</strong> — ${esc(dateLabel(record.date))} / ${esc(durationLabel(record.valueSeconds))}</li>`));
    (shoe.raceHistory || []).forEach((race) => entries.push(`<li><strong>レース</strong> — ${esc(dateLabel(race.date))} / ${esc(raceLabel(race.name))} / ${esc(number(race.distanceKm))} km / ${esc(durationLabel(race.durationSeconds))}</li>`));
    const usage = shoe.usageContext || {};
    if (usage.long && usage.long.tagged) entries.push(`<li><strong>ロング走</strong> — 20km以上 ${esc(usage.long.count)}回 / 最長 ${esc(number(usage.long.maxDistanceKm))} km</li>`);
    if (usage.trail && usage.trail.tagged) entries.push(`<li><strong>トレイル</strong> — ${esc(usage.trail.activityCount)}回 / ${esc(number(usage.trail.totalDistanceKm))} km</li>`);
    return entries.length ? `<section class="nj-record-section"><h2>レース・自己ベスト・ロング走・トレイル</h2><ul class="nj-context-list">${entries.join('')}</ul></section>` : '';
  }
  function mapRouteForShoe(mode, shoeId) {
    return {page:'map',mode:mode.id,mapShoe:shoeId,usage:Array.from(state.usage),sort:state.sort};
  }
  const mapCategories = (mode) => mode.domain === 'jog' ? ['JOG'] : ['INTERVAL','TEMPO','RACE'];
  function shoeMapLinks(shoe) {
    const order = tagsByCount(shoe);
    const place = (mode) => { const at = order.findIndex((tag) => mapCategories(mode).includes(tag)); return at < 0 ? order.length : at; };
    const available = maps.filter((mode) => mode.metric === 'pace-distance' && ['jog','point-race'].includes(mode.domain) && mode.items.some((item) => item.id === shoe.id)).sort((a, b) => place(a) - place(b));
    if (!available.length) return '';
    const links = available.map((mode) => `<a href="${esc(api.href(mapRouteForShoe(mode,shoe.id)))}" data-nj-to="map" data-nj-map-mode="${esc(mode.id)}" data-nj-map-selected="${esc(shoe.id)}">${mode.domain === 'jog' ? 'JOG' : 'POINT / RACE'} のマップ</a>`);
    return `<div class="nj-detail-map-links"><p>シューズマップで、ほかの靴と比べる</p><div>${links.join('')}</div></div>`;
  }
  function renderShoe(route) {
    const shoe = shoeById.get(route.shoeId);
    if (!shoe) { mount.innerHTML = `<section class="nj-running-page">${heading('シューズが見つかりません')}<p>指定されたシューズが見つかりません。 ${routeLink('gallery', '一覧へ戻る')}</p></section>`; return; }
    const extra = shoe.detailMetrics || {};
    const pending = shoe.myImpression && shoe.myImpression.pending;
    const impression = pending ? copy.impressionPending : shoe.myImpression && shoe.myImpression.text;
    const originMode = maps.find((mode) => mode.id === route.mode);
    const returnLabel = route.from === 'map' && originMode ? `← ${domainTitle(originMode)}の${shownMapModes(originMode).length > 1 ? '' : metricTitle(originMode)}マップへ戻る` : '← 一覧へ戻る';
    const backTo = {label:returnLabel.replace(/^← /, ''),short:route.from === 'map' && originMode ? 'マップへ戻る' : '一覧へ戻る'};
    const returnText = route.from === 'map' && originMode ? `<span class="nj-back-full">${esc(returnLabel)}</span><span class="nj-back-short" aria-hidden="true">← マップへ戻る</span>` : esc(returnLabel);
    mount.innerHTML = `<article class="nj-running-page nj-detail-page"><button type="button" class="nj-detail-back${route.from === 'map' && originMode ? ' nj-detail-back-map' : ''}" data-nj-back aria-label="${esc(returnLabel)}" title="${esc(returnLabel)}">${returnText}</button>${heading(shoe.name,'',markerNameHtml(shoe.name))}<div class="nj-running-book nj-detail-book"><div class="nj-running-rings" aria-hidden="true"><i></i><i></i><i></i></div><section class="nj-detail-identity"><figure class="nj-detail-photo-sheet">${photo(shoe, 'nj-detail-photo', false, 'detail')}${pbBadges(shoe)}<figcaption class="nj-visually-hidden">${esc(shoe.name)}の写真</figcaption></figure><div class="nj-detail-summary"><h2>用途と基本情報</h2>${(shoe.usageTags || []).length ? tags(shoe) : ''}${shoeMapLinks(shoe)}${shoeArticles(shoe)}<dl class="nj-identity-facts">${fact('開始日', dateLabel(shoe.startDate))}${fact('最終使用日', dateLabel(shoe.lastDate))}${fact('総距離', kmLabel(shoe.totalKm, ' km'))}${fact('総走行時間', hoursLabel(shoe.totalDurationSeconds))}${fact('ラン回数', countLabel(shoe.runCount))}${fact('全RUNNING平均ペース', paceLabel(shoe.paceAllSeconds))}${fact('平均距離', kmLabel(shoe.avgKm, ' km/回'))}${jogPace(shoe) ? fact('JOG 平均ペース', jogPace(shoe)) : ''}</dl></div></section>${pending || !impression ? '' : `<section class="nj-record-section"><h2>履いた感想</h2><p class="nj-source-paragraph">${esc(impression)}</p><p class="nj-record-disclaimer">${esc(copy.impressionDisclaimer)}</p></section>`}<section class="nj-record-section"><h2>実走データの傾向</h2>${profileMarkup(shoe)}${hasProfiles(shoe) ? `<p class="nj-record-disclaimer">${esc(String(copy.profileDisclaimer || '').replace('私の記録範囲で', `${dateText(revisedProfileThrough[shoe.id] || profileThrough)}までの私の記録の範囲で`))}</p>` : ''}</section><section class="nj-record-section nj-metrics-section"><h2>実走指標</h2><dl class="nj-detail-metric-grid">${fact('ピッチ（ケイデンス）', stepsLabel(extra.cadence))}${fact('ストライド', kmLabel(extra.stride, ' cm'))}${fact('接地時間', kmLabel(extra.gct, ' ms'))}${hasPointPace(shoe) ? fact('POINT / RACE 実効ペース', shoe.pacePoint) : ''}</dl>${hasPointPace(shoe) ? `<p class="nj-pace-method-note">${esc(paceMethodNote(shoe))}</p>` : ''}</section>${usageMarkup(shoe)}${contextMarkup(shoe)}<section class="nj-record-section"><h2>このページのデータについて</h2><p class="nj-source-paragraph">${esc(detailAbout(shoe,Boolean(impression) && !pending))}</p></section></div>${neighborNav(shoe,backTo)}${crossDiscovery()}</article>`;
  }
  function mapMode() { return maps.find((mode) => mode.id === state.mode) || maps[0]; }
  function shownMapModes(mode) {
    const pair = mapPairQuery?.matches ? ['pace-distance','cadence-stride'].map((metric) => maps.find((candidate) => candidate.domain === mode.domain && candidate.metric === metric)) : [];
    return pair.length && pair.every(Boolean) ? pair : [mode];
  }
  function paneOf(element) { return element?.closest?.('[data-nj-map-pane]')?.dataset.njMapPane || null; }
  function paneMode() { return maps.find((mode) => mode.id === mapPane) || mapMode(); }
  function paneKey() { return mapPane ? `@${mapPane}` : ''; }
  function metricTitle(mode) { return mode.metric === 'cadence-stride' ? 'ピッチ × ストライド' : 'ペース × 平均距離'; }
  function domainTitle(mode) { return mode.domain === 'jog' ? 'JOG' : 'POINT / RACE'; }
  function normalizeMapItem(item, mode) {
    return { ...item, name: shoeById.get(item.id).name, domain: mode.domain === 'jog' ? 'JOG' : 'POINT_RACE', xPercentile: item.x, yPercentile: item.y };
  }
  function anchorFor(item) { return { x: 56 + item.xPercentile / 100 * (1120 - 112), y: 44 + item.yPercentile / 100 * (720 - 88) }; }
  const markerBreakRules = [[/Cloud(?=[a-z])/g, 'Cloud|'], [/Waterproof/g, 'Water|proof'], [/HYPERWARP/g, 'HYPER|WARP'], [/KINVARA16/g, 'KINVARA|16'], [/Coreblack/g, 'Core|black'], [/Limelight/g, 'Lime|light'], [/Monster3/g, 'Monster|3'], [/ハイバウンス/g, 'ハイ|バウンス'], [/3(?=Hyper)/g, '3|'], [/monster(?=Lumos)/g, 'monster|'], [/アスレ(?=シューズ)/g, 'アスレ|']];
  function markerNameHtml(name) {
    const marked = markerBreakRules.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), String(name));
    return marked.split('|').map((part) => esc(part)).join('<wbr>');
  }
  function overlapsPlaced(x, y, placed) { return placed.some((other) => Math.abs(x - other.x) < 104 && Math.abs(y - other.y) < 54); }
  function preservesAxisSide(anchor, x, y) {
    if (anchor.x < 510 && x >= 560) return false;
    if (anchor.x > 610 && x <= 560) return false;
    if (anchor.y < 332 && y >= 360) return false;
    if (anchor.y > 388 && y <= 360) return false;
    return true;
  }
  function layoutInOrder(items, metric, limit, first) {
    const records = items.map((item) => ({ item, anchor: anchorFor(item), density: 0 }));
    records.forEach((record) => { record.density = records.filter((other) => other !== record && Math.abs(other.anchor.x - record.anchor.x) < 110 && Math.abs(other.anchor.y - record.anchor.y) < 62).length; });
    const pointRaceLayout = records.every((record) => record.item.domain === 'POINT_RACE');
    records.sort((a, b) => {
      const firstOrder = Number(first.has(b.item.id)) - Number(first.has(a.item.id));
      if (firstOrder) return firstOrder;
      const densityOrder = b.density - a.density;
      if (densityOrder) return densityOrder;
      if (pointRaceLayout) {
        const cornerExtreme = (record) => Number((record.item.xPercentile === 0 || record.item.xPercentile === 100) && (record.item.yPercentile === 0 || record.item.yPercentile === 100));
        const extremeOrder = cornerExtreme(b) - cornerExtreme(a);
        if (extremeOrder) return extremeOrder;
      }
      return a.item.id.localeCompare(b.item.id);
    });
    const directions = [0, Math.PI, -Math.PI / 2, Math.PI / 2, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
    const placed = [];
    const pick = (record, radiusLimit) => {
      const candidates = [{ dx: 0, dy: 0, distance: 0 }];
      for (let radius = 6; radius <= radiusLimit; radius += 6) directions.forEach((angle) => candidates.push({ dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius, distance: radius }));
      return candidates.find((candidate) => {
        const x = Math.max(54, Math.min(1066, record.anchor.x + candidate.dx));
        const y = Math.max(32, Math.min(688, record.anchor.y + candidate.dy));
        return Math.hypot(x - record.anchor.x, y - record.anchor.y) <= radiusLimit + .01 && preservesAxisSide(record.anchor, x, y) && !overlapsPlaced(x, y, placed);
      });
    };
    records.forEach((record) => {
      const chosen = pick(record, limit) || pick(record, limit * 2);
      if (!chosen) { const error = new Error(`${limit * 2}px以内で衝突を解決できませんでした: ${record.item.id}`); error.shoeId = record.item.id; throw error; }
      const x = Math.max(54, Math.min(1066, record.anchor.x + chosen.dx));
      const y = Math.max(32, Math.min(688, record.anchor.y + chosen.dy));
      placed.push({ item: record.item, anchorX: record.anchor.x, anchorY: record.anchor.y, x, y, displacement: Math.hypot(x - record.anchor.x, y - record.anchor.y) });
    });
    return placed.sort((a, b) => a.item.id.localeCompare(b.item.id));
  }
  function layoutWithStuckFirst(items, metric, maxDisplacement) {
    const beyond = (positions) => positions.filter((position) => position.displacement > maxDisplacement + .01);
    let firstTry;
    try { firstTry = layoutInOrder(items, metric, maxDisplacement, new Set()); }
    catch (error) { if (!error.shoeId) throw error; return layoutInOrder(items, metric, maxDisplacement, new Set([error.shoeId])); }
    const stuck = beyond(firstTry).map((position) => position.item.id);
    if (!stuck.length) return firstTry;
    let again;
    try { again = layoutInOrder(items, metric, maxDisplacement, new Set(stuck)); } catch (error) { return firstTry; }
    return beyond(again).length < stuck.length ? again : firstTry;
  }
  function collisionLayout(items, metric) {
    const maxDisplacement = metric === 'cadence-stride' ? 66 : 48;
    const beyond = (position) => position.displacement > maxDisplacement + .01;
    const usual = layoutWithStuckFirst(items, metric, maxDisplacement);
    const far = usual.filter(beyond);
    if (!far.length) return usual;
    const hidden = (position, index, positions) => position.displacement > 8 && positions.some((other) => other !== position && Math.abs(other.x - position.anchorX) < 42 && Math.abs(other.y - position.anchorY) < 21);
    const near = usual.filter((position) => far.some((target) => Math.abs(position.anchorX - target.anchorX) < 220 && Math.abs(position.anchorY - target.anchorY) < 124)).map((position) => position.item.id);
    let best = null;
    near.flatMap((id, index) => [[id], ...near.slice(index + 1).map((other) => [id, other])]).forEach((first) => {
      let positions;
      try { positions = layoutInOrder(items, metric, maxDisplacement, new Set(first)); } catch (error) { if (!error.shoeId) throw error; return; }
      if (positions.some(beyond) || positions.some(hidden)) return;
      const total = positions.reduce((sum, position) => sum + position.displacement, 0);
      if (!best || total < best.total - .01) best = { positions, total };
    });
    return best ? best.positions : usual;
  }
  function tooltipFacts(item, mode) {
    if (mode.metric === 'cadence-stride') {
      const cadence = item.coverage.cadence;
      const stride = item.coverage.stride;
      const context = [`<span>参考ペース ${esc(item.pace)}・ロング走 ${item.longCount ? `${esc(item.longCount)}件` : 'なし'}</span>`, `<span>対象記録：ピッチ ${esc(cadence.total)}件中${esc(cadence.valid)}件・ストライド ${esc(stride.total)}件中${esc(stride.valid)}件</span>`];
      if (mode.domain === 'point-race') context.push(`<span>POINT / RACE：INTERVAL ${esc(item.interval.total)}件中${esc(item.interval.effective)}件・TEMPO ${esc(item.tempoCount)}件・RACE ${esc(item.raceCount)}件</span>`);
      return fact('平均ピッチ（ケイデンス）', stepsLabel(item.cadence), 'nj-tooltip-primary') + fact('平均ストライド', number(item.stride) + ' cm', 'nj-tooltip-primary') + `<div class="nj-tooltip-wide nj-tooltip-summary"><dt>参考・対象記録</dt><dd>${context.join('')}</dd></div>`;
    }
    if (mode.domain === 'jog') return fact('平均ペース', item.pace) + fact('平均距離', number(item.distanceKm) + ' km/回') + fact('ジョグ回数', item.n + '回') + fact('ロング走記録', item.longContext ? 'あり' : 'なし');
    const interval = item.interval || {};
    const intervalDisplay = interval.total === 0 ? '対象なし' : interval.state === 'UNAVAILABLE_ZERO' ? `${interval.total}件中${interval.effective}件（利用不可）` : `${interval.total}件中${interval.effective}件`;
    return fact('POINT / RACE 実効ペース', item.pace) + fact('平均距離', number(item.distanceKm) + ' km/回') + fact('集計対象の記録', item.n + '件') + fact('ペース順位', `${item.paceRankFastToSlow} / ${item.populationCount}`) + fact('INTERVAL', intervalDisplay) + fact('TEMPO', item.tempoCount + '件') + fact('RACE', item.raceCount + '件') + fact('ロング走記録', item.longCount ? item.longCount + '件' : 'なし');
  }
  function coverageNote(item, mode) {
    if (mode.metric === 'cadence-stride') {
      const notes = [];
      if (item.coverage.cadence.state === 'AVAILABLE_PARTIAL') notes.push(`ピッチは${item.coverage.cadence.total}件中${item.coverage.cadence.valid}件の有効記録を反映`);
      if (item.coverage.stride.state === 'AVAILABLE_PARTIAL') notes.push(`ストライドは${item.coverage.stride.total}件中${item.coverage.stride.valid}件の有効記録を反映`);
      return notes.length ? `<p class="nj-evidence-note">${esc(notes.join('。'))}</p>` : '';
    }
    if (mode.domain === 'point-race') {
      if (item.interval.state === 'AVAILABLE_PARTIAL') return `<p class="nj-evidence-note">INTERVALは${esc(item.interval.total)}件中${esc(item.interval.effective)}件の判別済み疾走区間だけを反映</p>`;
      if (item.interval.state === 'UNAVAILABLE_ZERO') return '<p class="nj-evidence-note">INTERVALは有効区間を判別できないため未反映</p>';
      return '';
    }
    return item.evidenceState === 'ESTABLISHED' ? '' : `<p class="nj-evidence-note">${esc(item.evidence)}${item.evidenceState === 'INSUFFICIENT' ? '（1回）' : ''}</p>`;
  }
  function mapCardDecoration() {
    return '<span class="nj-map-card-decoration" aria-hidden="true"><span class="nj-map-card-curl"></span></span>';
  }
  function mapCardMarkup(shoe, item, mode, titleId, closeAttribute, mobile = false) {
    const domain = mode.domain === 'jog' ? 'JOG' : 'POINT / RACE';
    const detailClass = mobile ? 'nj-tooltip-detail nj-map-mobile-detail' : 'nj-tooltip-detail';
    return `${mapCardDecoration()}<div class="nj-map-card-head">${photo(shoe, 'nj-map-card-photo', false)}<div><span class="nj-running-eyebrow">${domain}</span><h3 id="${esc(titleId)}">${markerNameHtml(shoe.name)}</h3></div></div><div class="nj-map-card-content">${tags(shoe)}<dl class="nj-map-tooltip-facts">${tooltipFacts(item,mode)}</dl>${coverageNote(item,mode)}</div><div class="nj-map-tooltip-actions">${routeLink('shoe','詳しく見る',shoe.id,detailClass)}<button type="button" ${closeAttribute}>閉じる</button></div>`;
  }
  function mapMobileSelectionMarkup() {
    const shoe = shoeById.get(state.selected);
    const mode = mapMode();
    const item = mode?.items.find((candidate) => candidate.id === state.selected);
    return shoe && item ? `<article class="nj-map-mobile-card" data-domain="${esc(mode.domain)}" data-metric="${esc(mode.metric)}" role="region" aria-labelledby="nj-map-mobile-selection-title">${mapCardMarkup(shoe,item,mode,'nj-map-mobile-selection-title','data-nj-clear-map-selection',true)}</article>` : '';
  }
  function captureDetailReturnScroll() {
    return { scrollY:window.scrollY, mapScroll:mount.querySelector('.nj-map-scroll')?.scrollLeft || 0 };
  }
  function cancelDetailReturnScrollCapture() {
    if (detailReturnScrollTimer) clearTimeout(detailReturnScrollTimer);
    detailReturnScrollTimer = null;
  }
  function scheduleDetailReturnScrollCapture() {
    if (state.route.page !== 'map' || !state.selected || !state.detailReturnScroll) return;
    cancelDetailReturnScrollCapture();
    detailReturnScrollTimer = setTimeout(() => {
      detailReturnScrollTimer = null;
      if (state.route.page === 'map' && state.selected) state.detailReturnScroll = captureDetailReturnScroll();
    }, 160);
  }
  function mobileMapSelectionVisible() {
    const selection = mount.querySelector('.nj-map-mobile-selection');
    return Boolean(selection && getComputedStyle(selection).display !== 'none');
  }
  function syncMapMarkerSemantics() {
    const mobile = mobileMapSelectionVisible();
    mount.querySelectorAll('[data-nj-map-shoe]').forEach((marker) => {
      if (marker.dataset.njMapShoe === state.selected) marker.setAttribute('aria-current','true');
      else marker.removeAttribute('aria-current');
      if (mobile) { marker.setAttribute('role', 'link'); marker.removeAttribute('aria-controls'); marker.removeAttribute('aria-expanded'); }
      else { marker.removeAttribute('role'); marker.setAttribute('aria-controls', 'nj-map-tooltip'); marker.setAttribute('aria-expanded', String(state.tooltipId === marker.dataset.njMapShoe && paneOf(marker) === tooltipPane)); }
    });
  }
  function publicAxes(axes) {
    const word = (text) => String(text).replace('ストライド長め', 'ストライド大きめ').replace('ストライド短め', 'ストライド小さめ');
    return { x: { ...axes.x, left: word(axes.x.left), right: word(axes.x.right) }, y: { ...axes.y, top: word(axes.y.top), bottom: word(axes.y.bottom) } };
  }
  const cadenceNote = stepsNote(copy.cadence).replace('足の回転', '脚の回転');
  const mapLead = String(copy.mapDisclaimer || '').replace('相対的な位置を示しています', '順番を位置で示しています');
  const mapPlaceNote = 'シューズは、数字の順番で並べています。間の広さは、差の大きさではありません。重なる所は少しずらし、元の位置を細い線で示しています。';
  function mapScopeNote(mode) {
    const categories = mapCategories(mode);
    const listed = new Set(mode.items.map((item) => item.id));
    const absent = shoes.filter((shoe) => !listed.has(shoe.id));
    const isTrail = (shoe) => Boolean(shoe.usageContext?.trail?.activityCount);
    const hasRecord = (shoe) => (shoe.usageBreakdown || []).some((row) => categories.includes(row.category) && row.count > 0);
    const reasons = [];
    if (absent.some((shoe) => !isTrail(shoe) && !hasRecord(shoe))) reasons.push(`${mode.domain === 'jog' ? 'JOG' : 'POINT / RACE'}の記録がないシューズ`);
    if (absent.some(isTrail)) reasons.push('トレイルを走ったシューズ');
    if (absent.some((shoe) => !isTrail(shoe) && hasRecord(shoe))) reasons.push('最近追加したシューズ');
    return `${shoes.length}足のうち${listed.size}足を載せています。${reasons.length ? `${reasons.join('、')}は載せていないので、一覧からご覧ください。` : ''}`;
  }
  function mapSelectionFromRoute(route, mode) {
    return mode?.metric === 'pace-distance' && mode.items.some((item) => item.id === route.mapShoe) ? route.mapShoe : null;
  }
  function renderMap(route) {
    responsiveMapFocus = null;
    if (route.mode && maps.some((mode) => mode.id === route.mode)) state.mode = route.mode;
    const mode = mapMode();
    if (!mode) { mount.innerHTML = `<section class="nj-running-page">${heading('Shoes Museum')}<p>マップを表示できませんでした。ページを再読み込みしてください。</p></section>`; return; }
    state.mode = mode.id;
    state.selected = null;
    state.route = { page: 'map', mode: state.mode, usage:Array.from(state.usage), sort:state.sort };
    state.selected = mapSelectionFromRoute(route,mode);
    if (state.selected) state.route.mapShoe = state.selected;
    state.tooltipId = null;
    state.pinned = false;
    state.detailReturnScroll = null;
    const modes = shownMapModes(mode);
    const paired = modes.length > 1;
    mapPane = mode.id;
    tooltipPane = null;
    const count = `${mode.shoeCount}足 / ${mode.n}件の記録${recordedThrough ? `（${dateLabel(recordedThrough)}まで）` : ''}`;
    const directions = (shown) => shown.metric === 'cadence-stride' ? 'このマップでは、上がストライド大きめ、下がストライド小さめ、左がピッチ低め、右がピッチ高めの方向です。私のその用途の記録内での相対比較です。' : 'このマップでは、上がペースが速い、下がペースが遅い、左が距離が短い、右が距離が長い方向です。いずれも私のその用途の記録内での相対比較です。';
    const mapOpen = `<section class="nj-running-page nj-map-page">${heading('Shoes Museum', copy.galleryIntro)}${pageNav('map')}<div class="nj-running-book nj-map-book"><div class="nj-map-toolbar"><header class="nj-map-heading"><div><span class="nj-running-eyebrow">${paired ? '2つのマップ / 用途別' : `${esc(metricTitle(mode))} / 用途別`}</span><h2>用途別の相対位置マップ</h2></div><p role="status" aria-live="polite">${esc(count)}</p></header><div class="nj-map-switches"><div><p>用途</p><div class="nj-map-mode-controls" role="group" aria-label="マップの用途"><button type="button" data-nj-domain="jog" aria-pressed="${mode.domain === 'jog'}">JOG</button><button type="button" data-nj-domain="point-race" aria-pressed="${mode.domain === 'point-race'}">POINT / RACE</button></div></div>${paired ? '' : `<div><p>指標</p><div class="nj-map-mode-controls" role="group" aria-label="マップの指標"><button type="button" data-nj-metric="pace-distance" aria-pressed="${mode.metric === 'pace-distance'}">ペース × 平均距離</button><button type="button" data-nj-metric="cadence-stride" aria-pressed="${mode.metric === 'cadence-stride'}">ピッチ × ストライド</button></div></div>`}</div></div><div class="nj-map-interpretation nj-map-lead"><p>${esc(mapLead)}</p></div>`;
    const mapClose = (live) => `</div>${crossDiscovery()}<span class="nj-running-live" aria-live="polite">${live}</span></section>`;
    const fallbackMarkup = (shown) => {
      const fallbackLinks = shown.items.map((item) => shoeById.get(item.id)).filter(Boolean).map((shoe) => `<li>${routeLink('shoe', esc(shoe.name), shoe.id)}</li>`).join('');
      return `<div class="nj-map-fallback"><p>この地図は表示できませんでした。${paired ? '' : '上のボタンでほかの地図に切り替えるか、'}下の靴から詳しく見られます。</p><ul class="nj-map-fallback-list">${fallbackLinks}</ul></div>`;
    };
    const drawn = modes.map((shown) => {
      try { return { shown, positions: collisionLayout(shown.items.map((item) => normalizeMapItem(item, shown)), shown.metric) }; }
      catch (error) { return { shown, positions: null }; }
    });
    if (drawn.every((pane) => !pane.positions)) {
      mount.innerHTML = `${mapOpen}${fallbackMarkup(mode)}${mapClose(`${esc(mode.label)}の地図は表示できませんでした。`)}`;
      mapSelectionWasMobile = false;
      return;
    }
    const tooltipHome = drawn.find((pane) => pane.positions).shown;
    const paneMarkup = ({ shown, positions }, index) => {
      if (!positions) return fallbackMarkup(shown);
      const axes = publicAxes(shown.axes);
      const descriptionId = index ? 'nj-map-description-2' : 'nj-map-description';
      const describedBy = index ? 'aria-describedby="nj-map-description-2"' : 'aria-describedby="nj-map-description"';
      const across = (x) => `${Number((x / 11.2).toFixed(4))}%`;
      const down = (y) => `${Number((y / 7.2).toFixed(4))}%`;
      const leaders = positions.filter((position) => position.displacement > 8).map((position) => `<line x1="${across(position.anchorX)}" y1="${down(position.anchorY)}" x2="${across(position.x)}" y2="${down(position.y)}"/><circle cx="${across(position.anchorX)}" cy="${down(position.anchorY)}" r="2.5"/>`).join('');
      const markers = positions.map((position) => {
        const shoe = shoeById.get(position.item.id);
        const shortName = (labels.marker || {})[shoe.id] || shoe.name;
        const markerLabel = shown.metric === 'cadence-stride'
          ? `${shoe.name}、平均ピッチ ${stepsLabel(position.item.cadence)}、平均ストライド ${number(position.item.stride)} cm`
          : `${shoe.name}、${shown.domain === 'point-race' ? 'POINT / RACE 実効ペース' : '平均ペース'} ${position.item.pace}、平均距離 ${number(position.item.distanceKm)} km/回`;
        return `<button type="button" class="nj-map-marker" data-nj-map-shoe="${esc(shoe.id)}" data-anchor-x="${position.anchorX.toFixed(3)}" data-anchor-y="${position.anchorY.toFixed(3)}" data-map-x="${position.x.toFixed(3)}" data-map-y="${position.y.toFixed(3)}" data-displacement="${position.displacement.toFixed(3)}" data-tooltip-active="false" aria-label="${esc(markerLabel)}" aria-controls="nj-map-tooltip" aria-expanded="false" style="left:${across(position.x)};top:${down(position.y)}">${photo(shoe, 'nj-map-marker-photo', false, 'small')}<span>${markerNameHtml(shortName)}</span></button>`;
      }).join('');
      return `<div class="nj-map-axis-strip" aria-hidden="true"><span>← ${esc(axes.x.left)}</span><span class="nj-map-axis-pan">左右に動かせます</span><span>${esc(axes.x.right)} →</span></div><p class="nj-visually-hidden" id="${descriptionId}">${esc(directions(shown))} 表示幅に収まらない場合は、左右にスクロールできます。キーボードでは、この枠にフォーカスして左右の矢印キーで動かします。</p><div class="nj-map-scroll" role="group" tabindex="0" ${describedBy} aria-label="用途別シューズマップ${paired ? `（${esc(metricTitle(shown))}）` : ''}"><div class="nj-map-field" data-nj-map-pane="${esc(shown.id)}" data-domain="${shown.domain}" data-metric="${shown.metric}"><div class="nj-crosshair-line nj-crosshair-vertical" aria-hidden="true"></div><div class="nj-crosshair-line nj-crosshair-horizontal" aria-hidden="true"></div><div class="nj-crosshair-endpoints" aria-hidden="true"><span class="nj-crosshair-endpoint nj-endpoint-top" data-nj-endpoint="top">${esc(axes.y.top)}</span><span class="nj-crosshair-endpoint nj-endpoint-bottom" data-nj-endpoint="bottom">${esc(axes.y.bottom)}</span><span class="nj-crosshair-endpoint nj-endpoint-left" data-nj-endpoint="left">${esc(axes.x.left)}</span><span class="nj-crosshair-endpoint nj-endpoint-right" data-nj-endpoint="right">${esc(axes.x.right)}</span></div><svg class="nj-map-leader-layer" aria-hidden="true">${leaders}</svg><div class="nj-map-marker-layer">${markers}</div>${shown === tooltipHome ? `<aside id="nj-map-tooltip" class="nj-map-tooltip" data-metric="${shown.metric}" data-domain="${shown.domain}" role="region" aria-live="polite" aria-labelledby="nj-map-tooltip-title" hidden></aside>` : ''}</div></div>`;
    };
    const mapsMarkup = paired
      ? `<div class="nj-map-pair">${drawn.map((pane, index) => `<section class="nj-map-pane" aria-labelledby="nj-map-pane-title-${index + 1}"><h3 class="nj-map-pane-title" id="nj-map-pane-title-${index + 1}">${esc(metricTitle(pane.shown))}</h3>${paneMarkup(pane, index)}</section>`).join('')}</div>`
      : paneMarkup(drawn[0], 0);
    mount.innerHTML = `${mapOpen}${mapsMarkup}<div class="nj-map-mobile-selection" aria-live="polite">${mapMobileSelectionMarkup()}</div><div class="nj-map-interpretation nj-map-more"><p>${esc(mapScopeNote(mode))}</p><p>${esc(mapPlaceNote)}</p><p>${esc(copy.mapRelativeNote)}</p>${modes.some((shown) => shown.metric === 'cadence-stride') ? `<p>${esc(cadenceNote)}</p>` : ''}${mode.domain === 'point-race' ? '<p>' + esc(copy.pointRace) + '</p>' : ''}</div>${mapClose(drawn.every((pane) => pane.positions) && paired ? `${domainTitle(mode)}の2つのマップ（ペース × 平均距離、ピッチ × ストライド）を表示しています。` : `${esc(tooltipHome.label)}を表示しています。`)}`;
    mapSelectionWasMobile = mobileMapSelectionVisible();
    syncMapMarkerSemantics();
    suppressRestoredTooltip = false;
    const scrolls = Array.from(mount.querySelectorAll('.nj-map-scroll'));
    const scroll = scrolls[0];
    const mapBook = mount.querySelector('.nj-map-book');
    const mapScale = (box) => (box.clientWidth < 1280 && box.clientWidth >= 1127 ? (box.clientWidth - 1) / 1280 : 1);
    const fitMap = () => {
      scrolls.forEach((box) => {
        const scale = mapScale(box);
        if (scale === 1) { box.removeAttribute('data-map-scaled'); box.style.removeProperty('--nj-map-scale'); }
        else { box.dataset.mapScaled = 'true'; box.style.setProperty('--nj-map-scale', String(scale)); }
        const fits = box.scrollWidth <= box.clientWidth + 1;
        if (!fits && box.dataset.mapFits === 'true') {
          const here = box.querySelector('[data-nj-map-shoe]:focus') || box.querySelector('[data-nj-map-shoe][aria-current="true"]');
          box.scrollLeft = here ? Number(here.dataset.mapX) + 80 - box.clientWidth / 2 : (box.scrollWidth - box.clientWidth) / 2;
        }
        box.dataset.mapFits = String(fits);
      });
      if (mapBook) mapBook.dataset.mapOverflow = String(scrolls.some((box) => box.dataset.mapFits !== 'true'));
      if (state.tooltipId) positionTooltip(markerFor(state.tooltipId,tooltipPane));
    };
    fitMap();
    let width = 0, widthBefore = 0, widthAt = 0;
    const watchWidth = () => {
      const now = performance.now(), next = scroll.clientWidth, bounced = next === widthBefore && next > width && next - width <= 20 && now - widthAt < 100;
      widthBefore = width; width = next; widthAt = now;
      if (!bounced || scroll.dataset.mapFits !== 'true') fitMap();
    };
    if (window.ResizeObserver) { const watch = new ResizeObserver(watchWidth); mount.querySelectorAll('.nj-map-toolbar,.nj-map-lead').forEach((part) => watch.observe(part)); }
    if (window.ResizeObserver) { const watchField = new ResizeObserver(() => { if (state.tooltipId) positionTooltip(markerFor(state.tooltipId,tooltipPane)); }); mount.querySelectorAll('.nj-map-field').forEach((field) => watchField.observe(field)); }
    scrolls.forEach((box) => box.addEventListener('scroll', () => { if (state.tooltipId) positionTooltip(markerFor(state.tooltipId,tooltipPane)); scheduleDetailReturnScrollCapture(); api.persistState?.(); }, { passive: true }));
    mapFrame = requestAnimationFrame(() => {
      if (!mount.contains(scroll)) return;
      scroll.scrollLeft = Math.max(0, (1280 - scroll.clientWidth) / 2);
      if (state.selected && mode.items.some((item) => item.id === state.selected)) {
        const marker = markerFor(state.selected);
        if (marker) scroll.scrollLeft = Math.max(0, Number(marker.dataset.mapX) + 80 - scroll.clientWidth / 2);
      }
    });
    suppressTooltipReopen();
  }
  function markerFor(id, pane = mapPane) {
    const markers = Array.from(mount.querySelectorAll('[data-nj-map-shoe]')).filter((marker) => marker.dataset.njMapShoe === id);
    return markers.find((marker) => paneOf(marker) === pane) || markers[0];
  }
  function restoreMapSelection(reveal) {
    if (state.route.page !== 'map' || !state.selected || mount.hidden) return;
    const marker = markerFor(state.selected);
    if (!marker) return;
    if (reveal) marker.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    if (reveal && !mobileMapSelectionVisible()) showTooltip(state.selected,true);
  }
  function cancelTooltipHide() { if (tooltipHideTimer) clearTimeout(tooltipHideTimer); tooltipHideTimer = null; }
  function cancelTooltipSwitch() { if (tooltipSwitchTimer) clearTimeout(tooltipSwitchTimer); tooltipSwitchTimer = null; }
  function tooltipOpenFor(id) { return !state.pinned || (Boolean(state.selected) && state.tooltipId === state.selected && (id !== state.selected || mapPane !== tooltipPane)); }
  function requestTooltip(id) {
    if (!state.tooltipId || state.tooltipId === id) { cancelTooltipSwitch(); showTooltip(id,false); return; }
    cancelTooltipSwitch();cancelTooltipHide();
    const marker = markerFor(id);
    tooltipSwitchTimer = setTimeout(() => {
      tooltipSwitchTimer = null;
      if (marker?.matches(':hover') && !mobileMapSelectionVisible()) showTooltip(id,false);
    }, 90);
  }
  function suppressTooltipReopen() {
    suppressAutomaticTooltip = true;
    cancelAnimationFrame(tooltipInteractionFrame);
    tooltipInteractionFrame = requestAnimationFrame(() => {
      tooltipInteractionFrame = requestAnimationFrame(() => { suppressAutomaticTooltip = false; });
    });
  }
  function scheduleTooltipHide() { cancelTooltipHide(); tooltipHideTimer = setTimeout(() => { if (!state.pinned) hideTooltip(); }, 140); }
  function hideTooltip() {
    cancelTooltipHide();cancelTooltipSwitch();
    const tooltip = mount.querySelector('.nj-map-tooltip');
    if (tooltip) tooltip.hidden = true;
    state.tooltipId = null; state.pinned = false;
    mount.querySelectorAll('[data-nj-map-shoe]').forEach((marker) => { marker.setAttribute('aria-expanded','false'); marker.removeAttribute('aria-pressed'); marker.dataset.tooltipActive = 'false'; });
    syncMapMarkerSemantics();
  }
  function closeTooltip() {
    if (state.selected && state.tooltipId === state.selected) { clearMapSelection(); return; }
    const id = state.tooltipId;
    const pane = tooltipPane;
    suppressTooltipReopen();
    hideTooltip();
    const marker = markerFor(id,pane);
    if (marker) {
      suppressTooltipFocus = true;
      marker.focus({preventScroll:true});
      suppressTooltipFocus = false;
    }
  }
  function clearMapSelection() {
    const id = state.selected;
    const back = id ? `marker:${id}`+paneKey() : 'heading';
    api.stateChange({page:'map',mode:state.mode,usage:Array.from(state.usage),sort:state.sort},{replace:true,focusKey:back,returnFocus:back});
  }
  function showTooltip(id, pinned = false) {
    const marker = markerFor(id);
    const mode = maps.find((candidate) => candidate.id === paneOf(marker)) || paneMode();
    const item = mode.items.find((candidate) => candidate.id === id);
    const tooltip = mount.querySelector('.nj-map-tooltip');
    const field = marker?.closest('.nj-map-field');
    if (!item || !marker || !tooltip || !field) return;
    if (tooltip.parentElement !== field) field.append(tooltip);
    tooltip.dataset.metric = mode.metric;
    cancelTooltipHide();cancelTooltipSwitch(); state.tooltipId = id; state.pinned = pinned; mapPane = tooltipPane = mode.id;
    tooltip.hidden = false;
    tooltip.innerHTML = mapCardMarkup(shoeById.get(id),item,mode,'nj-map-tooltip-title','data-nj-close-tooltip');
    mount.querySelectorAll('[data-nj-map-shoe]').forEach((candidate) => { const active = candidate.dataset.njMapShoe === id; candidate.removeAttribute('aria-pressed'); candidate.dataset.tooltipActive = String(active); });
    syncMapMarkerSemantics();
    positionTooltip(marker);
  }
  function rectsOverlap(a,b) { return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
  function positionTooltip(marker) {
    const tooltip = mount.querySelector('.nj-map-tooltip');
    const field = tooltip?.closest('.nj-map-field');
    const scroll = tooltip?.closest('.nj-map-scroll');
    if (!marker || !tooltip || tooltip.hidden || !field || !scroll) return;
    tooltip.style.visibility = 'hidden'; tooltip.style.left = '0px'; tooltip.style.top = '0px'; tooltip.style.maxWidth = ''; tooltip.style.maxHeight = '';
    const mapRect = field.getBoundingClientRect(); const scrollRect = scroll.getBoundingClientRect(); const markerRect = marker.getBoundingClientRect();
    const safe = { left:Math.max(mapRect.left,scrollRect.left,8)-mapRect.left, right:Math.min(mapRect.right,scrollRect.right,innerWidth-8)-mapRect.left, top:Math.max(mapRect.top,scrollRect.top,8)-mapRect.top, bottom:Math.min(mapRect.bottom,scrollRect.bottom,innerHeight-8)-mapRect.top };
    tooltip.style.maxWidth = `${Math.max(160,safe.right-safe.left)}px`; tooltip.style.maxHeight = `${Math.max(120,safe.bottom-safe.top)}px`;
    const tooltipRect = tooltip.getBoundingClientRect(); const width = tooltipRect.width; const height = tooltipRect.height;
    const scale = mapRect.width / field.offsetWidth || 1;
    const local = { left:markerRect.left-mapRect.left, right:markerRect.right-mapRect.left, top:markerRect.top-mapRect.top, bottom:markerRect.bottom-mapRect.top };
    const gap = 14; const primaryX=(markerRect.left+markerRect.right)/2<innerWidth/2?'right':'left'; const primaryY=(markerRect.top+markerRect.bottom)/2<innerHeight/2?'below':'above';
    const combinations=[{x:primaryX,y:primaryY},{x:primaryX==='right'?'left':'right',y:primaryY},{x:primaryX,y:primaryY==='below'?'above':'below'},{x:primaryX==='right'?'left':'right',y:primaryY==='below'?'above':'below'}];
    const endpoints=Array.from(field.querySelectorAll('[data-nj-endpoint]')).map((element)=>{const r=element.getBoundingClientRect();return {left:r.left-mapRect.left,right:r.right-mapRect.left,top:r.top-mapRect.top,bottom:r.bottom-mapRect.top};});
    const otherMarkers=Array.from(field.querySelectorAll('[data-nj-map-shoe]')).filter((element)=>element!==marker).map((element)=>{const r=element.getBoundingClientRect();return {left:r.left-mapRect.left,right:r.right-mapRect.left,top:r.top-mapRect.top,bottom:r.bottom-mapRect.top};});
    const candidates=combinations.map((candidate,index)=>{const left=candidate.x==='right'?local.right+gap:local.left-width-gap;const top=candidate.y==='below'?local.bottom+gap:local.top-height-gap;const box={...candidate,left,top,right:left+width,bottom:top+height,index};return {...box,fits:left>=safe.left&&box.right<=safe.right&&top>=safe.top&&box.bottom<=safe.bottom,markerOverlap:rectsOverlap(box,local),endpointOverlap:endpoints.filter((endpoint)=>rectsOverlap(box,endpoint)).length,otherMarkerOverlap:otherMarkers.filter((other)=>rectsOverlap(box,other)).length};});
    let chosen=candidates.filter((candidate)=>candidate.fits&&!candidate.markerOverlap).sort((a,b)=>a.endpointOverlap-b.endpointOverlap||a.otherMarkerOverlap-b.otherMarkerOverlap||a.index-b.index)[0];
    if(!chosen){const fallback=candidates.find((candidate)=>!candidate.markerOverlap)||candidates[0];const left=Math.min(Math.max(fallback.left,safe.left),Math.max(safe.left,safe.right-width));const top=Math.min(Math.max(fallback.top,safe.top),Math.max(safe.top,safe.bottom-height));const bounded={...fallback,left,top,right:left+width,bottom:top+height};const alternatives=[{...bounded,left:local.right+gap,right:local.right+gap+width},{...bounded,left:local.left-width-gap,right:local.left-gap},{...bounded,top:local.bottom+gap,bottom:local.bottom+gap+height},{...bounded,top:local.top-height-gap,bottom:local.top-gap}].filter((candidate)=>candidate.left>=safe.left&&candidate.right<=safe.right&&candidate.top>=safe.top&&candidate.bottom<=safe.bottom&&!rectsOverlap(candidate,local)).map((candidate)=>({...candidate,endpointOverlap:endpoints.filter((endpoint)=>rectsOverlap(candidate,endpoint)).length,otherMarkerOverlap:otherMarkers.filter((other)=>rectsOverlap(candidate,other)).length})).sort((a,b)=>a.endpointOverlap-b.endpointOverlap||a.otherMarkerOverlap-b.otherMarkerOverlap);chosen=rectsOverlap(bounded,local)&&alternatives.length?alternatives[0]:bounded;}
    tooltip.style.left=`${chosen.left/scale}px`;tooltip.style.top=`${chosen.top/scale}px`;tooltip.style.visibility='visible';
  }
  function openMapShoeDetail(id) {
    const mode = mapMode();
    if (state.route.page !== 'map' || !shoeById.has(id) || !mode?.items.some((item) => item.id === id)) return;
    cancelDetailReturnScrollCapture();
    state.detailReturnScroll = captureDetailReturnScroll();
    const returnSnapshot = state.detailReturnScroll;
    hideTooltip();
    api.navigate({page:'shoe',shoeId:id,from:'map',mode:state.mode,usage:Array.from(state.usage),sort:state.sort},{returnFocus:`marker:${id}`+paneKey(),returnSnapshot,focusKey:'heading'});
  }
  function selectMapShoe(id) {
    openMapShoeDetail(id);
  }
  function render(route) {
    if(!mount) return;
    cancelTooltipHide();cancelDetailReturnScrollCapture();cancelAnimationFrame(mapFrame);cancelAnimationFrame(tooltipOpenFrame);cancelAnimationFrame(tooltipInteractionFrame);
    suppressAutomaticTooltip=false;
    state.usage=new Set((route.usage || []).filter((tag)=>Object.hasOwn(usageLabels,tag)));
    state.sort=Object.hasOwn(sortLabels,route.sort)?route.sort:'default';
    if(route.mode&&maps.some((mode)=>mode.id===route.mode))state.mode=route.mode;
    state.selected=route.selected&&shoeById.has(route.selected)?route.selected:null;
    const safeRoute={...route};
    if(route.page==='map'&&state.selected){
      state.selected=null;delete safeRoute.selected;api.replaceRoute(safeRoute);
    }
    state.route=safeRoute;
    if(safeRoute.page!=='map'){state.tooltipId=null;state.pinned=false;state.detailReturnScroll=null;}
    if(safeRoute.page==='shoe') renderShoe(safeRoute); else if(safeRoute.page==='map') renderMap(safeRoute); else renderGallery();
  }
  function changeMode(domain,metric) {
    const candidate=maps.find((mode)=>mode.domain===domain&&mode.metric===metric);if(!candidate)return;
    if(candidate.id===state.mode)return;
    api.announce(shownMapModes(candidate).length > 1 ? `${domainTitle(candidate)}の2つのマップに切り替えました。` : `${candidate.label}に切り替えました。`);
    const controlKey=domain===mapMode().domain?`metric:${metric}`:`domain:${domain}`;
    const options={focusKey:controlKey,returnFocus:controlKey};
    api.stateChange({page:'map',mode:candidate.id,usage:Array.from(state.usage),sort:state.sort},options);
  }
  if(mount){
    const captureMapDetailActivation = (target) => {
      if (state.route.page !== 'map' || !target?.matches?.('a[data-nj-to="shoe"]')) return;
      cancelDetailReturnScrollCapture();
      state.detailReturnScroll = captureDetailReturnScroll();
    };
    const rememberMapPane = (event) => { const pane = paneOf(event.target.closest?.('[data-nj-map-shoe],.nj-map-tooltip')); if (pane) mapPane = pane; };
    ['pointerover','pointermove','pointerdown','focusin','keydown','click'].forEach((type) => mount.addEventListener(type,rememberMapPane,true));
    const rebuildMaps = () => {
      if (state.route.page !== 'map' || mount.hidden) return;
      const active = document.activeElement;
      const inside = Boolean(active) && active !== mount && mount.contains(active);
      const shoeId = !inside ? null : active.matches('[data-nj-map-shoe]') ? active.dataset.njMapShoe : active.closest('.nj-map-tooltip,.nj-map-mobile-selection') ? state.tooltipId || state.selected : null;
      const same = !inside || shoeId ? '' : active.matches('.nj-map-scroll') ? '.nj-map-scroll' : active.dataset.njTo ? `[data-nj-to="${active.dataset.njTo}"]` : active.dataset.njRoute ? `[data-nj-route="${active.dataset.njRoute}"]` : `[data-nj-domain="${active.dataset.njDomain || mapMode().domain}"]`;
      renderMap({ ...state.route });
      const target = shoeId ? markerFor(shoeId) : same ? mount.querySelector(same) : null;
      if (target) { suppressTooltipFocus = true; target.focus({ preventScroll: true }); suppressTooltipFocus = false; }
    };
    if (mapPairQuery?.addEventListener) mapPairQuery.addEventListener('change',rebuildMaps); else if (mapPairQuery?.addListener) mapPairQuery.addListener(rebuildMaps);
    mount.addEventListener('pointerdown',(event)=>{
      suppressRestoredTooltip=false;
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      captureMapDetailActivation(event.target.closest('a[data-nj-to="shoe"]'));
    });
    mount.addEventListener('click',(event)=>{
      const tooltipSurface=event.target.closest('.nj-map-tooltip');
      if(tooltipSurface&&mount.contains(tooltipSurface)&&state.tooltipId&&!event.target.closest('a,button')){event.preventDefault();event.stopPropagation();openMapShoeDetail(state.tooltipId);return;}
      const target=event.target.closest('a[data-nj-to],button[data-nj-map-shoe],button[data-nj-domain],button[data-nj-metric],button[data-nj-remove-usage],button[data-nj-reset],button[data-nj-back],button[data-nj-top],button[data-nj-close-tooltip],button[data-nj-clear-map-selection]');
      if(!target||!mount.contains(target)){if(event.target.closest('.nj-map-field')&&!event.target.closest('.nj-map-tooltip')){if(state.selected)clearMapSelection();else{suppressTooltipReopen();hideTooltip();}}return;}
      if(target.matches('a[data-nj-to]')&&(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey))return;
      event.preventDefault();event.stopPropagation();
      if (target.dataset.njMapMode && target.dataset.njMapSelected) {
        const mode = maps.find((candidate) => candidate.id === target.dataset.njMapMode);
        const id = target.dataset.njMapSelected;
        if (mode && mapSelectionFromRoute({mapShoe:id},mode)) api.navigate(mapRouteForShoe(mode,id),{returnFocus:`detail-map:${mode.id}`,focusKey:`marker:${id}`,mapScroll:null,revealFocus:true});
        return;
      }
      if(target.dataset.njTo){const route={page:target.dataset.njTo,usage:Array.from(state.usage),sort:state.sort};if(target.dataset.njShoe)route.shoeId=target.dataset.njShoe;if(route.page==='map'){route.mode=state.mode;route.mapShoe=state.route.mapShoe;}if(route.page==='shoe'){route.from=state.route.page==='map'||state.route.page==='shoe'&&state.route.from==='map'?'map':'gallery';route.mode=state.mode;}const id=target.dataset.njShoe;const mapReturnFocus=target.classList.contains('nj-map-mobile-detail')?`mobile-map:${id}`:`marker:${id}`+paneKey();const returnFocus=id?(route.from==='map'?mapReturnFocus:`card:${id}`):route.page==='map'||route.page==='gallery'?`running-to:${route.page}`:undefined;const returnSnapshot=route.page==='shoe'&&state.route.page==='map'?state.detailReturnScroll:null;if(route.page==='shoe'&&state.route.page==='map'){cancelDetailReturnScrollCapture();hideTooltip();}api.navigate(route,{replace:target.classList.contains('nj-shoe-neighbor'),returnFocus,returnSnapshot,focusKey:'heading'});}
      else if(target.hasAttribute('data-nj-top')){window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});}
      else if(target.hasAttribute('data-nj-back')){if(api.back)api.back(target.dataset.njBack==='end'?'detail-end':'detail-back');else api.navigate({page:'gallery'});}
      else if(target.hasAttribute('data-nj-close-tooltip'))closeTooltip();
      else if(target.hasAttribute('data-nj-clear-map-selection'))clearMapSelection();
      else if(target.dataset.njMapShoe)selectMapShoe(target.dataset.njMapShoe);
      else if(target.dataset.njDomain){changeMode(target.dataset.njDomain,mapMode().metric);}
      else if(target.dataset.njMetric){changeMode(mapMode().domain,target.dataset.njMetric);}
      else if(target.hasAttribute('data-nj-reset')){const returnFocus=target.closest('.nj-running-empty')?'reset:empty':'reset:filters';api.stateChange({page:'gallery',usage:[],sort:'default'},{focusKey:'heading',revealFocus:true,returnFocus});}
      else if(target.dataset.njRemoveUsage){const usage=Array.from(state.usage).filter((tag)=>tag!==target.dataset.njRemoveUsage);api.stateChange({page:'gallery',usage,sort:state.sort},{focusKey:`usage:${target.dataset.njRemoveUsage}`,revealFocus:true,returnFocus:`remove-usage:${target.dataset.njRemoveUsage}`});}
    });
    mount.addEventListener('toggle',(event)=>{ if(event.target.matches&&event.target.matches('[data-nj-controls]')) controlsOpen=event.target.open; },true);
    const controlsFoldQuery = window.matchMedia('(max-width: 760px)');
    const openControlsOnWide = (event) => { if (event.matches) return; const fold = mount.querySelector('[data-nj-controls]'); if (fold && !fold.open) fold.open = true; };
    if (controlsFoldQuery.addEventListener) controlsFoldQuery.addEventListener('change', openControlsOnWide); else if (controlsFoldQuery.addListener) controlsFoldQuery.addListener(openControlsOnWide);
    mount.addEventListener('change',(event)=>{
      if(event.target.matches('[data-nj-sort]')){api.stateChange({page:'gallery',usage:Array.from(state.usage),sort:event.target.value},{focusKey:'sort',returnFocus:'sort'});}
      else if(event.target.matches('input[data-nj-usage]')){const tag=event.target.dataset.njUsage;const usage=new Set(state.usage);if(event.target.checked)usage.add(tag);else usage.delete(tag);api.stateChange({page:'gallery',usage:Array.from(usage),sort:state.sort},{focusKey:`usage:${tag}`,returnFocus:`usage:${tag}`});}
    });
    mount.addEventListener('pointerover',(event)=>{const marker=event.target.closest('[data-nj-map-shoe]');if(marker&&tooltipOpenFor(marker.dataset.njMapShoe)&&!suppressAutomaticTooltip&&!suppressRestoredTooltip&&!mobileMapSelectionVisible()&&event.pointerType!=='touch')requestTooltip(marker.dataset.njMapShoe);if(event.target.closest('.nj-map-tooltip')){cancelTooltipSwitch();cancelTooltipHide();}});
    mount.addEventListener('pointermove',(event)=>{if(!suppressRestoredTooltip||event.pointerType==='touch'||(!event.movementX&&!event.movementY))return;suppressRestoredTooltip=false;const marker=event.target.closest('[data-nj-map-shoe]');if(marker&&tooltipOpenFor(marker.dataset.njMapShoe)&&!mobileMapSelectionVisible())showTooltip(marker.dataset.njMapShoe,false);});
    mount.addEventListener('pointerout',(event)=>{if(state.pinned)return;const related=event.relatedTarget;if(related&&related.closest&&related.closest('[data-nj-map-shoe],.nj-map-tooltip'))return;if(event.target.closest('[data-nj-map-shoe],.nj-map-tooltip'))scheduleTooltipHide();});
    mount.addEventListener('focusin',(event)=>{const marker=event.target.closest('[data-nj-map-shoe]');const mobileControl=event.target.closest('.nj-map-mobile-selection')?event.target.closest('[data-nj-shoe],button'):null;if(marker&&marker.dataset.njRestoreFocus==='true')suppressRestoredTooltip=true;else if(marker)suppressRestoredTooltip=false;if(marker)responsiveMapFocus={kind:'marker',id:marker.dataset.njMapShoe};else if(mobileControl)responsiveMapFocus={kind:'mobile',id:mobileControl.dataset.njShoe||state.selected};else responsiveMapFocus=null;if(marker&&tooltipOpenFor(marker.dataset.njMapShoe)&&!suppressTooltipFocus&&!suppressAutomaticTooltip&&!suppressRestoredTooltip&&!mobileMapSelectionVisible()&&marker.dataset.njRestoreFocus!=='true')showTooltip(marker.dataset.njMapShoe,false);});
    mount.addEventListener('focusout',()=>{requestAnimationFrame(()=>{if(!state.pinned&&!mount.querySelector('[data-nj-map-shoe]:focus,.nj-map-tooltip :focus'))hideTooltip();});});
    mount.addEventListener('keydown',(event)=>{
      suppressRestoredTooltip=false;
      const mapMarker=event.target.closest('[data-nj-map-shoe]');
      if(event.key==='Enter'&&mapMarker){event.preventDefault();event.stopPropagation();openMapShoeDetail(mapMarker.dataset.njMapShoe);return;}
      if(event.key==='Enter')captureMapDetailActivation(event.target.closest('a[data-nj-to="shoe"]'));
      if(event.key==='Escape'&&state.tooltipId){event.preventDefault();closeTooltip();}
      else if(event.key==='Escape'&&state.selected&&event.target.closest('.nj-map-mobile-selection')){event.preventDefault();clearMapSelection();}
    });
  }
  addEventListener('keydown',(event)=>{
    if(state.route.page!=='map'||event.key!=='Escape'||event.defaultPrevented||mount.hidden)return;
    const inMap=mount.contains(event.target)||event.target===document.body||event.target===document.documentElement;
    if(state.tooltipId){event.preventDefault();if(inMap)closeTooltip();else{suppressTooltipReopen();hideTooltip();}}
    else if(state.selected&&inMap){event.preventDefault();clearMapSelection();}
  });
  addEventListener('scroll',scheduleDetailReturnScrollCapture,{passive:true});
  function syncToTop(){const button=mount&&mount.querySelector('.nj-to-top');if(button)button.toggleAttribute('data-nj-shown',window.scrollY>window.innerHeight*0.9);}
  addEventListener('scroll',syncToTop,{passive:true});
  addEventListener('resize',syncToTop,{passive:true});
  addEventListener('resize',()=>{
    cancelAnimationFrame(mapResizeFrame);
    mapResizeFrame=requestAnimationFrame(()=>{
      if(state.route.page!=='map'||mount.hidden)return;
      const wasMobile=mapSelectionWasMobile;
      const mobileVisible=mobileMapSelectionVisible();
      mapSelectionWasMobile=mobileVisible;
      syncMapMarkerSemantics();
      const activeElement=document.activeElement;
      const activeMobileControl=activeElement?.closest?.('.nj-map-mobile-selection')?activeElement:null;
      const activeMarker=activeElement?.matches?.('[data-nj-map-shoe]')?activeElement:null;
      const activeTooltip=activeElement?.closest?.('.nj-map-tooltip');
      const focusLostToDocument=!activeElement||activeElement===document.body||activeElement===document.documentElement;
      const id=activeMobileControl?.dataset.njShoe||activeMarker?.dataset.njMapShoe||(activeTooltip?state.tooltipId:null)||responsiveMapFocus?.id||state.selected||state.tooltipId;
      const focusVisible=(target)=>{if(!target)return;target.focus({preventScroll:true});const rect=target.getBoundingClientRect();if(rect.bottom<=0||rect.top>=innerHeight||rect.right<=0||rect.left>=innerWidth)target.scrollIntoView({block:'nearest',inline:'nearest'});};
      if(mobileVisible&&state.tooltipId){
        const transferResponsiveFocus=Boolean(activeMobileControl||activeMarker||activeTooltip);
        suppressTooltipReopen();hideTooltip();
        if(transferResponsiveFocus){const mobileLink=mount.querySelector(`.nj-map-mobile-selection [data-nj-shoe="${CSS.escape(id)}"]`);focusVisible(mobileLink||markerFor(id));}
      }else if(wasMobile&&!mobileVisible&&id&&(activeMobileControl||(focusLostToDocument&&responsiveMapFocus?.kind==='mobile'))){
        suppressTooltipReopen();
        focusVisible(markerFor(id));
      }
      if (wasMobile && !mobileVisible && state.selected) restoreMapSelection(false);
    });
  },{passive:true});
  addEventListener('focusin',(event)=>{
    if(state.route.page!=='map'||mount.contains(event.target))return;
    const documentFallback=(event.target===document.body||event.target===document.documentElement)&&mapSelectionWasMobile&&!mobileMapSelectionVisible();
    if(!documentFallback)responsiveMapFocus=null;
  },true);
  return {render,restoreMapSelection,durationLabel};
}

(() => {
  const root = document.getElementById('tsubotti-notebook-journey');
  if (!root) return;
  function applyImageFallback(image) {
    if (!(image instanceof HTMLImageElement) || !root.contains(image) || image.dataset.fallbackApplied === 'true') return;
    image.dataset.fallbackApplied = 'true';
    if (image.closest('.nj-social-item')) {
      const fallback = document.createElement('span');
      fallback.className = 'nj-icon-fallback'; fallback.setAttribute('aria-hidden','true'); fallback.textContent = 'IG'; image.replaceWith(fallback);
      return;
    }
    if (image.closest('.nj-brand')) {
      const fallback = document.createElement('span');
      fallback.className = 'nj-brand-fallback'; fallback.setAttribute('role','img'); fallback.setAttribute('aria-label',image.alt || 'tsubotti63'); fallback.textContent = 'tsubotti63'; image.replaceWith(fallback);
      return;
    }
    const fallback = document.createElement('span');
    fallback.className = `${image.className} nj-image-fallback`; fallback.setAttribute('role','img'); fallback.setAttribute('aria-label',image.alt || '写真を表示できません');
    fallback.textContent = image.alt ? `${image.alt}（写真を表示できません）` : '写真を表示できません'; image.replaceWith(fallback);
  }
  root.addEventListener('error',(event) => applyImageFallback(event.target),true);
  root.querySelectorAll('img').forEach((image) => { if(image.complete && image.naturalWidth === 0) applyImageFallback(image); });
  if (root.dataset.staticError === 'true') return;
  const data = JSON.parse(root.querySelector('#nj-data').textContent);
  const development = JSON.parse(root.querySelector('#nj-dev-data').textContent);
  const images = JSON.parse(root.querySelector('#nj-images').textContent);
  const shoeIds = new Set(data.shoes.map((shoe) => shoe.id));
  const usageKeys = new Set(Object.keys(data.labels?.usage || {}));
  const sortKeys = new Set(Object.keys(data.labels?.sort || {}));
  const mapIds = new Set(data.maps.map((mode) => mode.id));
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const runningStyle = {value:'ring'};
  const developmentStyle = {value:'navy'};
  const live = root.querySelector('#nj-global-live');
  const navigationIdentity = globalThis.crypto?.randomUUID?.() || `tdh-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let currentRoute;
  let pendingFocus = null;
  let stateSaveFrame = 0;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function mapModeFrom(domain, metric, fallbackId) {
    const fallback = data.maps.find((mode) => mode.id === fallbackId) || data.maps[0];
    const safeDomain = data.maps.some((mode) => mode.domain === domain) ? domain : null;
    const safeMetric = data.maps.some((mode) => mode.metric === metric) ? metric : null;
    const exact = safeDomain && safeMetric && data.maps.find((mode) => mode.domain === safeDomain && mode.metric === safeMetric);
    const domainMatch = safeDomain && data.maps.find((mode) => mode.domain === safeDomain && mode.metric === (safeMetric || fallback?.metric));
    const metricMatch = safeMetric && data.maps.find((mode) => mode.metric === safeMetric && mode.domain === (safeDomain || fallback?.domain));
    return (exact || domainMatch || metricMatch || fallback)?.id || '';
  }
  function applyQuery(base, params) {
    const route = {...base};
    const runningPage = ['gallery','map','shoe'].includes(route.page);
    if (runningPage) {
      const usage = (params.get('usage') || '').split(',').filter((tag) => usageKeys.has(tag));
      if (usage.length) route.usage = [...new Set(usage)];
      const sort = params.get('sort');
      if (sortKeys.has(sort)) route.sort = sort;
    }
    if (route.page === 'gallery' && params.get('view') === 'map') route.page = 'map';
    if (route.page === 'shoe' && (params.get('from') === 'map' || params.get('from') === 'gallery')) route.from = params.get('from');
    if (route.page === 'map' || (route.page === 'shoe' && route.from === 'map')) {
      const mode = mapModeFrom(params.get('domain'), params.get('metric'), route.mode);
      if (mapIds.has(mode)) route.mode = mode;
    }
    if (route.page === 'map') {
      const selected = params.get('selected') || params.get('inspect');
      if (shoeIds.has(selected)) route.selected = selected;
      const mapShoe = params.get('shoe');
      const mode = data.maps.find((candidate) => candidate.id === route.mode);
      if (mode?.metric === 'pace-distance' && mode.items.some((item) => item.id === mapShoe)) route.mapShoe = mapShoe;
    }
    if (route.page === 'development' && (params.get('section') === 'writing' || params.get('section') === 'code')) route.section = params.get('section');
    return route;
  }
  function normalizeDetailReturn(route) {
    if (route.page !== 'shoe') return route;
    const safe = {...route};
    const shoe = data.shoes.find((item) => item.id === safe.shoeId);
    if (!shoe) return safe;
    if (safe.from === 'map') {
      const mode = data.maps.find((item) => item.id === safe.mode);
      if (!mode?.items.some((item) => item.id === safe.shoeId)) {
        safe.from = 'gallery';
        delete safe.mode;
      }
    }
    if (safe.from !== 'map' && safe.usage?.length && !(shoe.usageTags || []).some((tag) => safe.usage.includes(tag))) delete safe.usage;
    return safe;
  }
  function legacyHashRoute(hash) {
    if (!hash) return null;
    const raw = hash.slice(1);
    const [pathPart, queryPart = ''] = raw.split('?');
    const path = pathPart.replace(/^\/+/, '');
    const query = new URLSearchParams(queryPart);
    let base = null;
    if (path === 'top' || path === 'home' || path === 'journey/home') base = {page:'home'};
    else if (path === 'profile' || path === 'about' || path === 'home-about' || path === 'journey/about') base = {page:'about'};
    else if (path === 'writing') base = {page:'writing'};
    else if (path === 'code') base = {page:'development',section:'code'};
    else if (path === 'development' || path === 'journey/development') base = {page:'development'};
    else if (path === 'running/notes' || path === 'notes') base = {page:'notes'};
    else if (path === 'running' || path === 'gallery' || path === 'journey/gallery') base = {page:query.get('view') === 'map' ? 'map' : 'gallery'};
    else if (path === 'journey/map') base = {page:'map'};
    else {
      const detail = path.match(/^(?:running\/shoes|detail|journey\/shoe)\/(shoe-\d{2})$/);
      if (detail && shoeIds.has(detail[1])) base = {page:'shoe',shoeId:detail[1]};
    }
    return base ? normalizeDetailReturn(applyQuery(base, query)) : null;
  }
  function routeFromLocation() {
    const legacy = legacyHashRoute(location.hash);
    if (legacy) return {route:legacy,legacy:true};
    const path = location.pathname.replace(/\/$/, '') || '/';
    let base;
    const detail = path.match(/^\/running\/shoes\/(shoe-\d{2})$/);
    if (detail && shoeIds.has(detail[1])) base = {page:'shoe',shoeId:detail[1]};
    else if (path === '/running') base = {page:'gallery'};
    else if (path === '/running/notes') base = {page:'notes'};
    else if (path === '/development') base = {page:'development'};
    else if (path === '/development/writing') base = {page:'writing'};
    else if (path === '/about') base = {page:'about'};
    else base = {page:'home'};
    return {route:normalizeDetailReturn(applyQuery(base, new URLSearchParams(location.search))),legacy:false};
  }
  function modeParts(route) {
    const mode = data.maps.find((candidate) => candidate.id === route.mode) || data.maps[0];
    return mode ? {domain:mode.domain,metric:mode.metric} : {};
  }
  function href(route) {
    let path = '/';
    if (route.page === 'development') path = '/development';
    else if (route.page === 'writing') path = '/development/writing';
    else if (route.page === 'about') path = '/about';
    else if (route.page === 'gallery' || route.page === 'map') path = '/running';
    else if (route.page === 'notes') path = '/running/notes';
    else if (route.page === 'shoe') path = `/running/shoes/${encodeURIComponent(route.shoeId)}`;
    const params = new URLSearchParams();
    if (route.usage?.length) params.set('usage', route.usage.join(','));
    if (route.sort && route.sort !== 'default') params.set('sort', route.sort);
    if (route.page === 'map') {
      params.set('view', 'map');
      const parts = modeParts(route);
      if (parts.domain) params.set('domain', parts.domain);
      if (parts.metric) params.set('metric', parts.metric);
      if (route.selected) params.set('selected', route.selected);
      if (route.mapShoe) params.set('shoe', route.mapShoe);
    }
    if (route.page === 'shoe' && route.from) {
      params.set('from', route.from);
      if (route.from === 'map') {
        const parts = modeParts(route);
        if (parts.domain) params.set('domain', parts.domain);
        if (parts.metric) params.set('metric', parts.metric);
      }
    }
    if (route.page === 'development' && route.section) params.set('section', route.section);
    const query = params.toString();
    return `${path}${query ? `?${query}` : ''}`;
  }
  function routeTitle(route) {
    if (route.page === 'home') return 'tsubotti63 Digital Hub';
    if (route.page === 'development') return 'Development — tsubotti63 Digital Hub';
    if (route.page === 'writing') return 'Writing — tsubotti63 Digital Hub';
    if (route.page === 'about') return 'About — tsubotti63 Digital Hub';
    if (route.page === 'notes') return 'Running Notes — tsubotti63 Digital Hub';
    if (route.page === 'shoe') return `${data.shoes.find((shoe) => shoe.id === route.shoeId)?.name || 'Shoes Museum'} — Shoes Museum — tsubotti63 Digital Hub`;
    return 'Shoes Museum — tsubotti63 Digital Hub';
  }
  function canonicalPath(route) {
    if (route.page === 'development') return '/development';
    if (route.page === 'writing') return '/development/writing';
    if (route.page === 'about') return '/about';
    if (route.page === 'gallery' || route.page === 'map') return '/running';
    if (route.page === 'notes') return '/running/notes';
    if (route.page === 'shoe') return `/running/shoes/${encodeURIComponent(route.shoeId)}`;
    return '/';
  }
  function routeDescription(route) {
    if (route.page === 'notes') return 'サブ3に挑戦する市民ランナーとしてnoteに書いている、ランニングの記事の一覧です。';
    if (route.page === 'writing') return 'ZennとnoteにAI・Python・データ活用の開発について書いた記事の一覧です。';
    if (route.page === 'development') return 'Garmin Running Data Normalizer、AI協働、Python、データ正規化、OSSの公開プロジェクトをまとめています。';
    if (route.page === 'about') {
      const best = data.shoes.flatMap((shoe) => shoe.pb || []).find((record) => record.label === 'FULL PB');
      return `フルマラソン33回完走、自己ベスト${running.durationLabel(best.valueSeconds)}。長期ランニングデータとPython・AI協働を起点に、分析と可視化を続けるtsubotti63のプロフィールです。`;
    }
    if (route.page === 'shoe') {
      const shoe = data.shoes.find((item) => item.id === route.shoeId);
      if (shoe && (shoe.totalKm == null || shoe.runCount == null)) return `${shoe.name}の実走記録。走行データは次の更新から掲載します。`;
      return shoe ? `${shoe.name}の実走記録。総距離${new Intl.NumberFormat('ja-JP',{minimumFractionDigits:1,maximumFractionDigits:1}).format(shoe.totalKm)} km、${shoe.runCount}回の走行データ、用途、ペース${shoe.myImpression?.text && !shoe.myImpression.pending ? '、履いた感想' : ''}を掲載しています。` : 'シューズの実走記録。';
    }
    if (route.page === 'gallery' || route.page === 'map') return '実際に走った49足を、写真・用途・走行記録・4つの相対位置マップからたどるShoes Museumです。';
    return '走ること。つくること。その記録。ランニングの実走データと、AI・Python・OSSの開発記録をまとめています。';
  }
  function updateMetadata(route) {
    document.title = routeTitle(route);
    const canonicalOrigin = 'https://tsubotti63.github.io';
    const canonicalUrl = new URL(canonicalPath(route), canonicalOrigin).toString();
    const description = routeDescription(route);
    const shoe = route.page === 'shoe' && data.shoes.find((item) => item.id === route.shoeId);
    const imageUrl = new URL(shoe ? `/assets/shoes/detail/${shoe.id}.jpg` : '/og.png', canonicalOrigin).toString();
    const imageAlt = shoe?.imageAlt || 'tsubotti63 Digital Hub — Running, Development, Personal Notes';
    const imageSize = shoe ? '1800' : '1730';
    const imageHeight = shoe ? '1800' : '909';
    const setters = [
      ['meta[name="description"]','content',description],
      ['link[rel="canonical"]','href',canonicalUrl],
      ['meta[property="og:title"]','content',routeTitle(route)],
      ['meta[property="og:description"]','content',description],
      ['meta[property="og:url"]','content',canonicalUrl],
      ['meta[property="og:image"]','content',imageUrl],
      ['meta[property="og:image:width"]','content',imageSize],
      ['meta[property="og:image:height"]','content',imageHeight],
      ['meta[property="og:image:alt"]','content',imageAlt],
      ['meta[name="twitter:title"]','content',routeTitle(route)],
      ['meta[name="twitter:description"]','content',description],
      ['meta[name="twitter:image"]','content',imageUrl],
      ['meta[name="twitter:image:alt"]','content',imageAlt],
    ];
    setters.forEach(([selector,attribute,value]) => document.querySelector(selector)?.setAttribute(attribute,value));
  }
  function announce(message) {
    if (!live) return;
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = message; });
  }
  function currentMapScroll() { return root.querySelector('.nj-map-scroll')?.scrollLeft || 0; }
  function historyRecord(route, options = {}) {
    return {version:2,navigationIdentity,entryId:options.entryId || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,route:{...route},scrollY:options.scrollY ?? 0,mapScroll:options.mapScroll === null ? null : options.mapScroll ?? 0,focusKey:options.focusKey ?? null,readOn:Boolean(options.readOn),moreOpen:options.moreOpen ?? null,internalParent:Boolean(options.internalParent)};
  }
  function currentIdentityRecord(candidate, route) {
    if (candidate?.navigationIdentity === navigationIdentity) return candidate;
    return historyRecord(route,{
      entryId:candidate?.entryId,
      scrollY:Number(candidate?.scrollY) || 0,
      mapScroll:candidate && Object.hasOwn(candidate,'mapScroll') ? candidate.mapScroll : 0,
      focusKey:candidate?.focusKey ?? null,
      readOn:Boolean(candidate?.readOn),
      moreOpen:candidate?.moreOpen ?? null,
      internalParent:Boolean(candidate?.internalParent),
    });
  }
  function replaceHistorySafely(state, url) {
    try { history.replaceState(state, '', url); return true; } catch { return false; }
  }
  function outsideViewport(element) {
    const rect = element.getBoundingClientRect();
    return rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth;
  }
  function hasReadOn(key) {
    const selector = selectorForFocus(key);
    const target = selector && root.querySelector(selector);
    return Boolean(target) && outsideViewport(target);
  }
  function moreLists() { return Array.from(root.querySelectorAll('[data-route-view]:not([hidden]) .ns-note-more')); }
  function saveCurrent(focusKeyValue, viewportSnapshot = null) {
    if (!currentRoute) return;
    if (stateSaveFrame) clearTimeout(stateSaveFrame);
    stateSaveFrame = 0;
    const prior = currentIdentityRecord(history.state?.tdh,currentRoute);
    const record = {
      ...prior,
      route:{...currentRoute},
      scrollY:Number.isFinite(viewportSnapshot?.scrollY) ? viewportSnapshot.scrollY : window.scrollY,
      mapScroll:Number.isFinite(viewportSnapshot?.mapScroll) ? viewportSnapshot.mapScroll : currentMapScroll(),
    };
    if (focusKeyValue !== undefined) { record.focusKey = focusKeyValue; record.readOn = false; }
    else record.readOn = hasReadOn(prior.focusKey);
    record.moreOpen = moreLists().map((more) => more.open);
    replaceHistorySafely({...history.state,tdh:record},href(currentRoute));
  }
  function queueCurrentSave() {
    if (!currentRoute) return;
    if (stateSaveFrame) clearTimeout(stateSaveFrame);
    stateSaveFrame = setTimeout(() => { stateSaveFrame = 0; saveCurrent(); }, 250);
  }
  function selectorForFocus(key) {
    if (!key) return null;
    if (key === 'main') return '#nj-main';
    if (key === 'heading') return '[data-route-view]:not([hidden]) h1';
    if (key === 'sort') return '[data-nj-sort]';
    if (key === 'header-brand') return '.nj-site-header .nj-brand[data-nj-route="home"]';
    if (key === 'detail-back') return '.nj-detail-back';
    if (key === 'detail-end') return '.nj-shoe-neighbor-list';
    if (key === 'reset:filters') return '.nj-active-filters [data-nj-reset]';
    if (key === 'reset:empty') return '.nj-running-empty [data-nj-reset]';
    if (typeof key !== 'string') return null;
    if (key.startsWith('card:')) return `.nj-shoe-card[data-shoe-id="${CSS.escape(key.slice(5))}"] .nj-shoe-card-link`;
    if (key.startsWith('marker:')) { const [shoeId, pane] = key.slice(7).split('@'); return `${pane ? `[data-nj-map-pane="${CSS.escape(pane)}"] ` : ''}[data-nj-map-shoe="${CSS.escape(shoeId)}"]`; }
    if (key.startsWith('mobile-map:')) return `.nj-map-mobile-selection [data-nj-to="shoe"][data-nj-shoe="${CSS.escape(key.slice(11))}"]`;
    if (key.startsWith('tooltip-detail:')) return `.nj-map-tooltip [data-nj-to="shoe"][data-nj-shoe="${CSS.escape(key.slice(15))}"]`;
    if (key.startsWith('detail-map:')) return `.nj-detail-map-links [data-nj-map-mode="${CSS.escape(key.slice(11))}"]`;
    if (key.startsWith('usage:')) return `input[data-nj-usage="${CSS.escape(key.slice(6))}"]`;
    if (key.startsWith('remove-usage:')) return `[data-nj-remove-usage="${CSS.escape(key.slice(13))}"]`;
    if (key.startsWith('domain:')) return `[data-nj-domain="${CSS.escape(key.slice(7))}"]`;
    if (key.startsWith('metric:')) return `[data-nj-metric="${CSS.escape(key.slice(7))}"]`;
    if (key.startsWith('header-route:')) return `.nj-site-nav [data-nj-route="${CSS.escape(key.slice(13))}"]`;
    if (key.startsWith('footer-route:')) return `.nj-site-footer [data-nj-route="${CSS.escape(key.slice(13))}"]`;
    if (key.startsWith('cross-route:')) return `[data-route-view]:not([hidden]) .nj-cross-link [data-nj-route="${CSS.escape(key.slice(12))}"]`;
    if (key.startsWith('home-card:')) return `.nj-world-card-link[data-nj-route="${CSS.escape(key.slice(10))}"]`;
    if (key.startsWith('home-route:')) return `[data-route-view="home"] [data-nj-route="${CSS.escape(key.slice(11))}"]:not(.nj-world-card-link)`;
    if (key.startsWith('about-route:')) return `[data-route-view="about"] .nj-about-links [data-nj-route="${CSS.escape(key.slice(12))}"]`;
    if (key.startsWith('running-to:')) return `[data-route-view="running"] [data-nj-to="${CSS.escape(key.slice(11))}"]`;
    if (key === 'section:writing') return '#pn-writing-title';
    if (key === 'section:code') return '#pn-projects-title';
    return null;
  }
  function focusByKey(key, reveal = false) {
    const selector = selectorForFocus(key);
    let target = selector && root.querySelector(selector);
    const visible = (element) => {
      if (!element) return false;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    if (!visible(target) && key?.startsWith('marker:') && key.includes('@')) target = root.querySelector(selectorForFocus(key.split('@')[0]));
    if (!visible(target) && key?.startsWith('mobile-map:')) { target = root.querySelector(`[data-nj-map-shoe="${CSS.escape(key.slice(11))}"]`); reveal = true; }
    if (!visible(target)) {
      if (key?.startsWith('card:') || key?.startsWith('marker:')) pendingFocus = key;
      return null;
    }
    if (!target.matches('a,button,input,select,[tabindex]')) target.setAttribute('tabindex','-1');
    const revealSection = reveal || key === 'section:writing' || key === 'section:code';
    const restoringMapMarker = target.matches('[data-nj-map-shoe]');
    if (restoringMapMarker) target.dataset.njRestoreFocus = 'true';
    target.focus({preventScroll:true});
    if (restoringMapMarker) delete target.dataset.njRestoreFocus;
    if (revealSection) target.scrollIntoView({block:'nearest',inline:'nearest'});
    if (pendingFocus === key) pendingFocus = null;
    return target;
  }
  function restore(record, focusOverride, revealFocus = false) {
    const restoringRoute = currentRoute;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (currentRoute !== restoringRoute) return;
      const requestedFocus = focusOverride ?? record?.focusKey ?? pendingFocus;
      if (requestedFocus && pendingFocus && pendingFocus !== requestedFocus) pendingFocus = null;
      if (record?.moreOpen) moreLists().forEach((more,index) => { if (record.moreOpen[index]) more.open = true; });
      const focusTarget = focusByKey(requestedFocus,false);
      const mapScroll = root.querySelector('.nj-map-scroll');
      if (mapScroll && Number.isFinite(record?.mapScroll)) mapScroll.scrollLeft = record.mapScroll;
      window.scrollTo({top:Number(record?.scrollY) || 0,left:0,behavior:'instant'});
      requestAnimationFrame(() => {
        if (currentRoute !== restoringRoute) return;
        if (mapScroll && Number.isFinite(record?.mapScroll)) mapScroll.scrollLeft = record.mapScroll;
        window.scrollTo({top:Number(record?.scrollY) || 0,left:0,behavior:'instant'});
        if (focusTarget && (revealFocus || (!record?.readOn && outsideViewport(focusTarget)))) focusTarget.scrollIntoView({block:'nearest',inline:'nearest'});
        if (currentRoute.page === 'map' && currentRoute.mapShoe) running.restoreMapSelection(record?.mapScroll === null);
        resetQuick();
      });
    }));
  }
  function transition(next, options = {}) {
    const samePage = next.page === currentRoute.page;
    const sameUrl = href(next) === href(currentRoute);
    if (sameUrl) {
      if (options.focusKey) { focusByKey(options.focusKey,options.revealFocus); if (options.toTop) { window.scrollTo(0,0); saveCurrent(options.focusKey); } resetQuick(); }
      return;
    }
    const replace = Boolean(options.replace);
    const inheritedParent = Boolean(history.state?.tdh?.internalParent);
    if (!replace) saveCurrent(options.returnFocus,options.returnSnapshot);
    const routeBefore = currentRoute;
    currentRoute = {...next};
    const mapScroll = Object.hasOwn(options,'mapScroll') ? options.mapScroll : next.page === 'map' && !samePage ? null : options.keepScroll || samePage ? currentMapScroll() : 0;
    const record = historyRecord(currentRoute,{scrollY:!options.toTop && (options.keepScroll || samePage) ? window.scrollY : 0,mapScroll,focusKey:options.focusKey ?? (samePage ? null : 'heading'),internalParent:replace ? inheritedParent : true});
    try {
      if (replace) history.replaceState({...history.state,tdh:record},'',href(currentRoute));
      else history.pushState({...history.state,tdh:record},'',href(currentRoute));
    } catch {
      const target = href(currentRoute);
      currentRoute = routeBefore;
      location.assign(target);
      return;
    }
    render();
    restore(record,options.focusKey,options.revealFocus);
  }
  function back(returnFocus = null) {
    const record = history.state?.tdh;
    if (record?.navigationIdentity === navigationIdentity && record.internalParent) { saveCurrent(returnFocus); history.back(); return; }
    if (currentRoute.page === 'shoe' && currentRoute.from === 'map') {
      transition({page:'map',mode:currentRoute.mode,selected:currentRoute.shoeId,usage:currentRoute.usage,sort:currentRoute.sort},{focusKey:`marker:${currentRoute.shoeId}`,mapScroll:null,revealFocus:true,returnFocus});
      return;
    }
    if (currentRoute.page === 'shoe') {
      transition({page:'gallery',usage:currentRoute.usage,sort:currentRoute.sort},{focusKey:`card:${currentRoute.shoeId}`,revealFocus:true,returnFocus});
      return;
    }
    transition({page:'home'},{focusKey:'heading',returnFocus});
  }

  const api = {
    escape,
    image(id,size) {
      const item = images[id];
      return item ? (size === 'small' ? item.marker : size === 'detail' ? item.detail || item.gallery : item.gallery || item.galleryDisplay800) : '';
    },
    imageSet(id) {
      const item = images[id];
      return item?.galleryDisplay800 ? {srcset:`${item.galleryDisplay400} 400w, ${item.galleryDisplay800} 800w, ${item.gallery} 1600w`,sizes:'(max-width:760px) 91px, (max-width:835px) calc((91vw - 104px) / 2 * 1.03), (max-width:1208px) calc((91vw - 168px) / 3 * 1.03), (max-width:1599px) calc((91vw - 208px) / 4 * 1.03), 360px'} : null;
    },
    href,
    announce,
    persistState:queueCurrentSave,
    runningArticles:development.notes?.running?.articles || [],
    replaceRoute(next) {
      currentRoute = {...next};
      const prior = history.state?.tdh || historyRecord(currentRoute);
      replaceHistorySafely({...history.state,tdh:{...prior,route:{...currentRoute}}},href(currentRoute));
    },
    navigate(next,options={}) { if (typeof next === 'string') next={page:next}; transition(next,options); },
    stateChange(next,options={}) { transition(next,{...options,keepScroll:true}); },
    back,
  };

  const running = createJourneyRunning(root,data,api);
  function chosenStyle() { return ['gallery','shoe','map','notes'].includes(currentRoute.page) ? runningStyle.value : ['development','writing'].includes(currentRoute.page) ? developmentStyle.value : 'home'; }
  function breadcrumbLabel(route) {
    if (route.page === 'home') return 'Home';
    if (route.page === 'gallery') return 'Home / Running / 49足の一覧';
    if (route.page === 'map') return 'Home / Running / シューズマップ';
    if (route.page === 'notes') return 'Home / Running / Running Notes';
    if (route.page === 'shoe') return `Home / Running / ${data.shoes.find((shoe) => shoe.id === route.shoeId)?.name || 'シューズ詳細'}`;
    if (route.page === 'development') return 'Home / Development';
    if (route.page === 'writing') return 'Home / Development / Writing';
    if (route.page === 'about') return 'Home / About';
    return 'Home';
  }
  const crumbRoutes = {Home:'home',Running:'gallery',Development:'development',About:'about'};
  function breadcrumbHtml(text) {
    const parts = text.split(' / ');
    return parts.map((part, index) => index < parts.length - 1 && crumbRoutes[part]
      ? `<a href="${escape(href({page:crumbRoutes[part]}))}" data-nj-route="${crumbRoutes[part]}">${escape(part)}</a>`
      : `<span aria-current="page">${escape(part)}</span>`).join(' / ');
  }
  const siteHeader = root.querySelector('.nj-site-header');
  const quick = document.createElement('div');
  quick.className = 'nj-quick';
  quick.innerHTML = `<div class="nj-quick-bar"><a class="nj-quick-brand" href="/" data-nj-route="home" aria-label="tsubotti63 Home"></a><button type="button" class="nj-quick-back" data-nj-quick-back hidden></button><nav class="nj-site-nav nj-quick-nav" aria-label="ページの途中から移る">${siteHeader.querySelector('.nj-site-nav').innerHTML}</nav></div>`;
  quick.querySelector('.nj-quick-brand').append(siteHeader.querySelector('.nj-brand img').cloneNode());
  siteHeader.after(quick);
  const quickMove = {last:0,turn:0,up:false};
  function showQuick(shown) { quick.toggleAttribute('data-nj-shown',shown); }
  function resetQuick() { quickMove.last = quickMove.turn = window.scrollY; quickMove.up = false; showQuick(false); }
  function syncQuick() {
    const y = Math.min(Math.max(0,window.scrollY),Math.max(0,document.documentElement.scrollHeight - innerHeight));
    if (y === quickMove.last) return;
    const up = y < quickMove.last;
    if (up !== quickMove.up) { quickMove.up = up; quickMove.turn = quickMove.last; }
    quickMove.last = y;
    if (y < siteHeader.offsetTop + siteHeader.offsetHeight) showQuick(false);
    else if (up && quickMove.turn - y > 40) showQuick(true);
    else if (!up && y - quickMove.turn > 12) showQuick(false);
  }
  addEventListener('scroll',syncQuick,{passive:true});
  root.addEventListener('focusin',(event) => {
    if (quick.contains(event.target)) return;
    const clear = () => { if (event.target.getBoundingClientRect().top < quick.offsetHeight) resetQuick(); };
    clear(); requestAnimationFrame(clear);
  });
  function syncQuickBack() {
    const source = currentRoute.page === 'shoe' ? root.querySelector('.nj-detail-back') : null;
    const button = quick.querySelector('.nj-quick-back');
    button.hidden = !source;
    if (source) { button.textContent = source.querySelector('.nj-back-short')?.textContent || source.textContent; button.setAttribute('aria-label',source.getAttribute('aria-label').replace(/^← /,'')); }
  }
  function render() {
    root.dataset.page = currentRoute.page;
    root.dataset.style = chosenStyle();
    const activeView = ['gallery','shoe','map'].includes(currentRoute.page) ? 'running' : currentRoute.page === 'writing' ? 'development' : currentRoute.page;
    root.querySelectorAll('.nj-dev-subnav [data-nj-route]').forEach((anchor) => { if (anchor.dataset.njRoute === currentRoute.page) anchor.setAttribute('aria-current','page'); else anchor.removeAttribute('aria-current'); });
    const devTitle = root.querySelector('.ns-development .ns-heading h1');
    if (devTitle && activeView === 'development') devTitle.firstChild.textContent = currentRoute.page === 'writing' ? 'Writing' : 'Development';
    root.querySelectorAll('[data-route-view]').forEach((view) => { view.hidden = view.dataset.routeView !== activeView; });
    const subnav = root.querySelector('[data-running-subnav]');
    subnav.hidden = !['gallery','map','notes'].includes(currentRoute.page);
    subnav.querySelectorAll('[data-nj-route]').forEach((anchor) => {
      const current = anchor.dataset.njRoute === 'notes' ? currentRoute.page === 'notes' : ['gallery','map'].includes(currentRoute.page);
      if (current) anchor.setAttribute('aria-current','page'); else anchor.removeAttribute('aria-current');
    });
    const location = root.querySelector('.nj-location');
    location.hidden = currentRoute.page === 'home';
    root.querySelector('.nj-breadcrumb').innerHTML = breadcrumbHtml(breadcrumbLabel(currentRoute));
    root.querySelectorAll('.nj-site-nav [data-nj-route], .nj-site-footer nav [data-nj-route]').forEach((anchor) => {
      const routeName = anchor.dataset.njRoute;
      const current = routeName === currentRoute.page || routeName === 'gallery' && ['gallery','map','shoe','notes'].includes(currentRoute.page) || routeName === 'development' && currentRoute.page === 'writing';
      if (current) anchor.setAttribute('aria-current','page'); else anchor.removeAttribute('aria-current');
    });
    if (activeView === 'running') running.render(currentRoute);
    syncQuickBack();
    showQuick(false);
    updateMetadata(currentRoute);
    if (currentRoute.section) pendingFocus = `section:${currentRoute.section}`;
  }

  const projectContainer = root.querySelector('.ns-projects');
  development.projects.forEach((project,index) => {
    const item = document.createElement('a');
    item.className = 'ns-project'; item.href = project.url; item.target = '_blank'; item.rel = 'noopener noreferrer';
    item.innerHTML = `<span class="ns-row-number">${String(index+1).padStart(2,'0')}</span><div><h3>${escape(project.title)}&nbsp;<span aria-hidden="true">↗</span></h3><p>${escape(project.description)}</p></div>`;
    const group = document.createElement('div'); group.className = 'ns-project-group'; group.append(item);
    if (project.guide) {
      const guide = document.createElement('a');
      guide.className = 'ns-project-guide'; guide.href = project.guide.url; guide.target = '_blank'; guide.rel = 'noopener noreferrer';
      guide.innerHTML = `<b>${escape(project.guide.label)}&nbsp;<span aria-hidden="true">↗</span></b><small>${escape(project.guide.note)}</small>`;
      group.append(guide);
    }
    projectContainer.append(group);
  });
  projectContainer.querySelector('.ns-count').textContent = String(development.projects.length).padStart(2,'0');
  const keepOpenOnWide = (more, width) => {
    const wide = window.matchMedia(`(min-width:${width}px)`);
    let openedByWidth = false;
    const sync = () => {
      if (wide.matches && !more.open) { more.open = true; openedByWidth = true; }
      else if (!wide.matches && openedByWidth && !more.contains(document.activeElement)) { more.open = false; openedByWidth = false; }
    };
    sync();
    if (wide.addEventListener) wide.addEventListener('change', sync); else if (wide.addListener) wide.addListener(sync);
  };
  const writingContainer = root.querySelector('.ns-writing');
  development.articles.forEach((article,index) => {
    const item = document.createElement('a');
    item.className = 'ns-article'; item.href = article.url; item.target = '_blank'; item.rel = 'noopener noreferrer';
    item.innerHTML = `<span>${String(development.articles.length-index).padStart(2,'0')}</span><div><h3>${escape(article.title)}&nbsp;<span aria-hidden="true">↗</span></h3>${article.date ? `<time datetime="${escape(article.date)}">${escape(article.date)}</time>` : ''}</div>`;
    writingContainer.append(item);
  });
  const zennItems = [...writingContainer.querySelectorAll(':scope > .ns-article')];
  if (zennItems.length > 5) {
    const more = document.createElement('details'); more.className = 'ns-note-more';
    more.innerHTML = `<summary>もっと見る（${zennItems.length - 5}本）</summary>`;
    zennItems.slice(5).forEach((item) => more.append(item));
    writingContainer.append(more);
    keepOpenOnWide(more, 2400);
  }
  writingContainer.querySelector('.ns-count').textContent = String(development.articles.length).padStart(2,'0');
  const NOTE_VISIBLE = 5;
  root.querySelectorAll('[data-note-list]').forEach((container) => {
    const feed = development.notes?.[container.dataset.noteList];
    const list = feed?.articles || [];
    const addArticle = (article,index,parent) => {
      const item = document.createElement('a');
      item.className = 'ns-article'; item.href = article.url; item.target = '_blank'; item.rel = 'noopener noreferrer';
      item.innerHTML = `<span>${String(list.length-index).padStart(2,'0')}</span><div><h3>${escape(article.title)}&nbsp;<span aria-hidden="true">↗</span></h3><time datetime="${escape(article.date)}">${escape(article.date)}</time></div>`;
      parent.append(item);
    };
    list.slice(0,NOTE_VISIBLE).forEach((article,index) => addArticle(article,index,container));
    if (list.length > NOTE_VISIBLE) {
      const more = document.createElement('details'); more.className = 'ns-note-more';
      more.innerHTML = `<summary>もっと見る（${list.length - NOTE_VISIBLE}本）</summary>`;
      list.slice(NOTE_VISIBLE).forEach((article,index) => addArticle(article,index+NOTE_VISIBLE,more));
      container.append(more);
      keepOpenOnWide(more, container.dataset.noteList === 'running' ? 1600 : 2400);
    }
    container.querySelector('.ns-count').textContent = String(list.length).padStart(2,'0');
    if (feed?.profile) {
      const link = document.createElement('p'); link.className = 'ns-small';
      link.innerHTML = `<span>noteの記事は外部サイトのリンクです。</span><a href="${escape(feed.profile)}" target="_blank" rel="noopener noreferrer">noteで全部見る ↗</a>`;
      container.append(link);
    }
  });
  const externalNote = document.createElement('p');
  externalNote.className = 'ns-small'; externalNote.innerHTML = '<span>Zennの記事は外部サイトのリンクです。</span><a href="https://zenn.dev/tsubotti63" target="_blank" rel="noopener noreferrer">Zennで全部見る ↗</a>'; writingContainer.append(externalNote);

  function routeLinkReturnFocus(link) {
    const target = link.dataset.njRoute;
    if (link.closest('.nj-quick')) return null;
    if (link.matches('.nj-brand')) return 'header-brand';
    if (link.closest('.nj-site-nav')) return `header-route:${target}`;
    if (link.closest('.nj-site-footer')) return `footer-route:${target}`;
    if (link.closest('.nj-cross-link')) return `cross-route:${target}`;
    if (link.matches('.nj-world-card-link')) return `home-card:${target}`;
    if (link.closest('[data-route-view="home"]')) return `home-route:${target}`;
    if (link.closest('.nj-about-links')) return `about-route:${target}`;
    return null;
  }
  root.addEventListener('click',(event) => {
    const skipLink = event.target.closest('.nj-skip-link');
    if (skipLink && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      const main = root.querySelector('#nj-main');
      requestAnimationFrame(() => {
        main?.focus({preventScroll:false});
        main?.scrollIntoView({block:'start'});
      });
      return;
    }
    if (event.target.closest('[data-nj-quick-back]')) { event.preventDefault(); back(null); return; }
    const link = event.target.closest('[data-nj-route]');
    if (link && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); const returnFocus=routeLinkReturnFocus(link); transition({page:link.dataset.njRoute},{focusKey:'heading',revealFocus:true,returnFocus,toTop:true}); return; }
  });
  function normalizeLegacyHashEntry() {
    const parsed = routeFromLocation();
    if (!parsed.legacy) return false;
    if (stateSaveFrame) { clearTimeout(stateSaveFrame); stateSaveFrame = 0; }
    const focusKey = parsed.route.section ? `section:${parsed.route.section}` : 'heading';
    const record = historyRecord(parsed.route,{scrollY:0,mapScroll:parsed.route.page === 'map' ? null : 0,focusKey,internalParent:true});
    replaceHistorySafely({...history.state,tdh:record},href(parsed.route));
    currentRoute = record.route; render(); restore(record,focusKey,true);
    return true;
  }
  const handlePopstate = (event) => {
    const candidateState = event.detail;
    const candidateRecord = candidateState?.tdh;
    if (normalizeLegacyHashEntry()) return;
    if (stateSaveFrame) { clearTimeout(stateSaveFrame); stateSaveFrame = 0; }
    const parsed = routeFromLocation().route;
    const record = currentIdentityRecord(candidateRecord,parsed);
    if (candidateRecord?.navigationIdentity !== navigationIdentity) replaceHistorySafely({...candidateState,tdh:record},href(record.route));
    currentRoute = record.route || parsed; render(); restore(record);
  };
  document.addEventListener('tdh:popstate',handlePopstate);
  addEventListener('hashchange',() => { normalizeLegacyHashEntry(); });

  const initial = routeFromLocation();
  currentRoute = initial.route;
  const previousInitialRecord = history.state?.tdh;
  const initialRecord = previousInitialRecord
    ? {...currentIdentityRecord(previousInitialRecord,currentRoute),route:{...currentRoute}}
    : historyRecord(currentRoute,{scrollY:window.scrollY,mapScroll:currentRoute.page === 'map' ? null : 0,focusKey:currentRoute.section ? `section:${currentRoute.section}` : null,internalParent:false});
  replaceHistorySafely({...history.state,tdh:initialRecord},href(currentRoute));
  root.dataset.ready = 'true';
  render();
  restore(initialRecord,initial.route.section ? `section:${initial.route.section}` : undefined);
  addEventListener('scroll',queueCurrentSave,{passive:true});
  addEventListener('pagehide',() => saveCurrent(),{capture:true});
})();
