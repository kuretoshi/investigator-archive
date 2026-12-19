import { abilities, backupFormat, blank, categories, ccfolia, cocFigures, cocScoreLabels, defaultPaletteTemplate, imageUrl, normalize, number, pointTotal, rollCocBase, sources, statusFor, webUrl } from './model.mjs';
import { cellCoords, emoAbilities, emoMarkers, emoSkillDefaults, emoTarget, emoVitals, emotions, extraGames, ruleKey, ruleName, ruleOptions, shinobiBackgrounds, shinobiCategories, shinobiFields, shinobiId, shinobiMatrix, shinobiNinpo, shinobiOugi, shinobiRelations, shinobiScenario, shinobiTarget, shinobiTools } from './game-rules.mjs';
import { charashFileLimit, charashToken, toShinobi } from './game-formats.mjs';
import { toExtraWarehouse } from './extra-formats.mjs';

const main = document.querySelector('#main');
const library = document.querySelector('#library');
const dialog = document.querySelector('#dialog');
const content = document.querySelector('#dialog-content');
const notice = document.querySelector('#notice');
const filter = document.querySelector('#edition-filter');
const stateFilter = document.querySelector('#state-filter');
const search = document.querySelector('#search');
const workingTabs = { profile: '基本情報', abilities: '能力値', skills: '技能', equipment: '装備・所持品', notes: 'メモ' };
const emoTabs = { profile: '基本情報', abilities: '能力値', skills: '技能', resonance: '共鳴', equipment: '装備・所持品', notes: 'メモ' };
const shinobiTabs = { profile: '基本情報', abilities: '生命力・特技', ninja: '忍法・奥義', scenario: 'シナリオ・関係', notes: 'メモ' };
const extraGame = () => Object.hasOwn(extraGames, sheet?.system) ? extraGames[sheet.system] : null;
function sheetTabs() {
  const game = extraGame();
  if (game) return { profile: '基本情報', ...(game.status.length ? { abilities: '能力値・状態' } : {}),
    ...Object.fromEntries(Object.entries(game.sections).map(([key, section]) => [key, section.title])), notes: 'メモ' };
  return sheet.system === 'shinobigami' ? shinobiTabs : sheet.system === 'emoklore' ? emoTabs : workingTabs;
}
const statusLabels = { active: '活動中', retired: '引退', lost: 'ロスト' };
const destinations = {
  coc: { ccfolia: 'ココフォリア', iachara: sources.iachara, hokanjo: sources.hokanjo, charaeno: sources.charaeno, charash: sources.charash },
  emoklore: { ccfolia: 'ココフォリア', charash: sources.charash },
  shinobigami: { ccfolia: 'ココフォリア', shinobi: sources.shinobi },
  insane: { ccfolia: 'ココフォリア', insane: sources.insane },
  dx3: { ccfolia: 'ココフォリア', dx3: sources.dx3 },
  gaiacare: { ccfolia: 'ココフォリア' },
  '10_st': { ccfolia: 'ココフォリア' },
};
const emoSkillFields = { name: '技能名', specialty: '専門分野', marker: '種類', level: 'Lv', ability: '参照能力', target: '判定値の上書き' };
const echoFields = { scenario: 'シナリオ', emotion: '感情', consumed: '消費済み' };
const profileFields = {
  name: '探索者名', reading: 'ふりがな', occupation: '職業', age: '年齢', sex: '性別', birthplace: '出身',
  residence: '居住地', height: '身長', weight: '体重', hair: '髪の色', eyes: '瞳の色', skin: '肌の色',
};
const weaponFields = { name: '武器名', value: '成功率', damage: 'ダメージ', range: '射程', attacks: '攻撃回数', ammo: '装弾数', hp: '耐久力', malfunction: '故障', detail: '備考' };
const itemFields = { name: '品名', count: '個数', price: '単価', detail: '備考' };
const skillFields = { name: '技能名', category: '分類', value: '合計', base: '初期', occupation: '職業', interest: '興味', growth: '成長', other: 'その他' };
let sheets = [];
let sheet = null;
let tab = 'profile';
let dirty = false;
let timer;
let preview = [];
let destination = 'ccfolia';
let includeMemo = false;
let includeSecrets = false;
let updateCharash = false;
let charashBatchZip = '';
let acquiredOnly = false;
let busy = false;
let loadError = '';

function h(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function button(action, label, cls = 'secondary', attrs = '') {
  return `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${h(label)}</button>`;
}

function options(values, selected) {
  return Object.entries(values).map(([value, label]) => `<option value="${h(value)}"${String(selected) === value ? ' selected' : ''}>${h(label)}</option>`).join('');
}

function input(path, label, value, type = 'text') {
  return `<input type="${type}" data-field="${h(path)}" aria-label="${h(label)}" value="${h(value)}"${type === 'number' ? ' step="any"' : ''}>`;
}

function field(path, label, value, type) {
  return `<label class="field"><span>${h(label)}</span>${input(path, label, value, type)}</label>`;
}

function area(path, label, value, rows = 5) {
  return `<label class="field"><span>${h(label)}</span><textarea data-field="${h(path)}" rows="${rows}">${h(value)}</textarea></label>`;
}

async function request(path, method = 'GET', value) {
  const response = await fetch('/api/' + path, method === 'GET' ? {} : {
    method, headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: JSON.stringify(value),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '操作を完了できませんでした。');
  return result;
}

function notify(message, error = false) {
  clearTimeout(timer);
  notice.classList.toggle('error', error);
  notice.textContent = message;
  timer = setTimeout(() => { notice.textContent = ''; }, error ? 8000 : 4000);
}

function avatar(value) {
  const url = imageUrl(value.portrait);
  return `<span class="avatar" aria-hidden="true">${url ? `<img src="${h(url)}" loading="lazy" alt="">` : h(Array.from(value.name || '探')[0])}</span>`;
}

function findSheets() {
  const terms = search.value.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return sheets.filter(item => {
    const haystack = [item.name, item.reading, item.occupation, item.shinobigami?.clan, item.shinobigami?.subclan, item.shinobigami?.player, ...item.tags].join(' ').normalize('NFKC').toLocaleLowerCase();
    return (!filter.value || filter.value === ruleKey(item))
      && (!stateFilter.value || (stateFilter.value === 'favorite' ? item.favorite : stateFilter.value === item.state))
      && terms.every(term => haystack.includes(term));
  }).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt));
}

function renderLibrary() {
  const found = findSheets();
  document.querySelector('#count').textContent = found.length === sheets.length ? String(sheets.length) : `${found.length} / ${sheets.length}`;
  library.innerHTML = found.length ? found.map(item => `<button type="button" data-action="select" data-id="${h(item.id)}" class="list-row${sheet?.id === item.id ? ' selected' : ''}"${sheet?.id === item.id ? ' aria-current="true"' : ''}>
    ${avatar(item)}<span><strong>${h(item.name)}</strong><small>${h([ruleKey(item) === '6' || ruleKey(item) === '7' ? item.edition + '版' : ruleName(item), item.occupation || item.shinobigami?.subclan || item.shinobigami?.clan, item.state === 'active' ? '' : statusLabels[item.state]].filter(Boolean).join(' · '))}</small></span>
    ${item.favorite ? '<span class="star" aria-label="お気に入り">★</span>' : ''}
  </button>`).join('') : `<p class="list-empty">${h(loadError || (sheets.length ? '条件に一致する探索者がいません。' : '探索者がまだ登録されていません。'))}</p>`;
}

function profilePanel() {
  const ninja = sheet.system === 'shinobigami';
  const game = extraGame();
  const fields = { ...profileFields, name: ninja || game ? 'キャラクター名' : sheet.system === 'emoklore' ? '共鳴者名' : profileFields.name };
  if (ninja) delete fields.occupation;
  return `<section class="panel"><h3>プロフィール</h3><div class="grid">
    ${Object.entries(fields).map(([key, label]) => field(key, label, sheet[key])).join('')}
  </div></section>
  ${game ? extraFields('ゲーム情報', game.profile) : ''}
  ${ninja ? `<section class="panel"><h3>流派・経歴</h3><div class="grid">
    ${Object.entries(shinobiFields).map(([key, label]) => key === 'race'
      ? `<label class="field"><span>${h(label)}</span><select data-field="shinobigami.race">${options({ 1: '忍者', 2: '一般人', 3: '半忍' }, sheet.shinobigami.race)}</select></label>`
      : field('shinobigami.' + key, label, sheet.shinobigami[key])).join('')}
    </div></section>` : ''}
  <section class="panel"><h3>管理</h3><div class="grid">
    ${sheet.system === 'coc' ? `<label class="field"><span>ルール</span><select data-field="edition">${options({ 6: ruleOptions[6], 7: ruleOptions[7] }, sheet.edition)}</select></label>`
      : `<div class="field"><span>ゲームシステム</span><strong>${h(ruleName(sheet))}</strong></div>`}
    <label class="field"><span>状態</span><select data-field="state">${options(statusLabels, sheet.state)}</select></label>
    ${field('tags', 'タグ（スペースまたは読点区切り）', Array.isArray(sheet.tags) ? sheet.tags.join('、') : sheet.tags)}
    <label class="field"><span>立ち絵ファイル</span><input type="file" class="file" id="portrait-file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
    ${field('portrait', '立ち絵URL', sheet.portrait?.startsWith('data:') ? '' : sheet.portrait, 'url')}
    ${sheet.portrait ? `<div class="actions">${button('remove-portrait', '立ち絵を外す', 'quiet')}</div>` : ''}
    <div class="span-all">${field('source.url', '参照URL', sheet.source?.url, 'url')}</div>
    ${webUrl(sheet.source?.url) ? `<a class="sheet-link span-all" href="${h(webUrl(sheet.source.url))}" target="_blank" rel="noopener noreferrer">参照シートを開く ↗</a>` : ''}
  </div></section>`;
}

function statusPanel(keys) {
  return `<section class="panel"><h3>ステータス</h3><div class="vitals">
    ${keys.map(key => `<div class="vital"><strong>${h(key)}</strong><div class="vital-fields">
      ${field('status.' + key + '.value', '現在', sheet.status[key].value, 'number')}
      ${field('status.' + key + '.max', '上限', sheet.status[key].max, 'number')}
    </div></div>`).join('')}</div></section>`;
}

function cocAbilityPanel() {
  const figure = cocFigures(sheet);
  const columns = Object.entries(cocScoreLabels);
  const seven = sheet.edition === 7;
  const output = (path, value) => `<output data-coc-value="${path}">${h(value ?? '—')}</output>`;
  const rows = [
    ['能力値', key => abilities.includes(key) || seven && key === 'luck'
      ? input('coc.base.' + key, cocScoreLabels[key] + ' 能力値', sheet.coc.base[key], 'number')
      : output('base.' + key, figure.base[key])],
    ['増加分', key => input('coc.increase.' + key, cocScoreLabels[key] + ' 増加分', sheet.coc.increase[key], 'number')],
    ['一時的', key => input('coc.temporary.' + key, cocScoreLabels[key] + ' 一時的', sheet.coc.temporary[key], 'number')],
    ['現在値', key => output('scores.' + key, figure.scores[key])],
  ];
  const trackers = [['HP', 'HP'], ['MP', 'MP'], ['SAN', '正気度']];
  if (sheet.coc.remaining.luck != null) trackers.push(['luck', '幸運']);
  return `<section class="panel"><div class="panel-head"><h3>能力値</h3>
    ${button('roll-abilities', 'ランダム', 'secondary', 'title="基本値をまとめて振る"')}</div>
    <div class="table-scroll"><table class="coc-scores" aria-label="能力値と補正"><thead><tr><th scope="col"></th>
      ${columns.map(([, label]) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(([label, cell]) => `<tr><th scope="row">${label}</th>${columns.map(([key]) => `<td>${cell(key)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <div class="coc-details">
      ${trackers.map(([key, label]) => {
        const status = figure.status[key === 'luck' ? '幸運' : key];
        return `<div class="coc-detail"><span>${h(label)}</span><div class="coc-inline">
          ${input('coc.remaining.' + key, label + 'の記録値', sheet.coc.remaining[key], 'number')}
          <span aria-label="上限">/ ${output('status.' + (key === 'luck' ? '幸運' : key) + '.max', status.max)}</span>
        </div></div>`;
      }).join('')}
      <div class="coc-detail"><span>ダメージボーナス</span>${output('damageBonus', figure.damageBonus || '—')}
        ${sheet.coc.damageOverride ? field('coc.damageOverride', 'ダメージボーナスの個別設定', sheet.coc.damageOverride) : ''}</div>
      <div class="coc-detail" title="現在の正気度を基準に、5分の1を失ったときの値"><span>不定の目安</span>${output('sanityThreshold', figure.sanityThreshold)}</div>
      ${seven ? `<div class="coc-detail"><span>ビルド</span>${output('build', figure.build)}</div>
        <div class="coc-detail"><span>MOV（移動量）</span><div class="coc-inline">
          ${output('moveBase', figure.moveBase)} <span aria-hidden="true">+</span>
          ${input('coc.moveBonus', 'MOV補正', sheet.coc.moveBonus, 'number')}
          <span aria-hidden="true">=</span> ${output('move', figure.move)}</div></div>` : ''}
    </div></section>`;
}

function abilityPanel() {
  const game = extraGame();
  if (game) {
    const attributes = Object.entries(game.abilities);
    return (attributes.length ? `<section class="panel"><h3>能力値</h3><div class="grid grid-4">
      ${attributes.map(([key, label]) => field('abilities.' + key, label, sheet.abilities[key], 'number')).join('')}</div></section>` : '')
      + statusPanel(game.status) + (game.derived ? extraFields('副能力値', game.derived, true) : '');
  }
  if (sheet.system === 'shinobigami') return statusPanel(statusFor(sheet.system)) + shinobiMatrixPanel();
  if (sheet.system === 'emoklore') {
    const base = emoVitals(sheet.abilities);
    const spent = Object.keys(emoAbilities).filter(key => key !== 'fortune').reduce((sum, key) => sum + (sheet.abilities[key] ?? 0), 0);
    return `<section class="panel"><div class="panel-head"><h3>能力値</h3><span class="help" data-ability-total>配分 ${spent} / ${25 + sheet.emoklore.abilityBonus}</span></div>
      <div class="grid grid-4">${Object.entries(emoAbilities).map(([key, label]) => field('abilities.' + key, label, sheet.abilities[key], 'number')).join('')}
      ${field('emoklore.abilityBonus', '能力値ポイント補正', sheet.emoklore.abilityBonus, 'number')}</div></section>
      <p class="help" data-emo-vitals>自動計算の上限 · HP ${base.HP ?? '—'} / MP ${base.MP ?? '—'}。現在値と上限は個別に設定できます。</p>
      ${statusPanel(statusFor(sheet.system))}`;
  }
  return cocAbilityPanel();
}

function table(name, title, columns, rowData, extra = '', rowsToShow = null) {
  const isSkill = name === 'skills';
  const isEmo = isSkill && sheet.system === 'emoklore';
  const visible = rowsToShow ?? rowData.map((_, index) => index);
  return `<section class="panel">
    <div class="panel-head"><h3>${h(title)} <small>${rowData.length ? '(' + rowData.length + ')' : ''}</small></h3>
    <div class="actions">${extra}${button('add-row', '＋ 追加', 'secondary', `data-table="${name}"`)}</div></div>
    ${visible.length ? `<div class="table-scroll"><table class="${isSkill && !isEmo ? 'skills' : 'equipment'}" aria-label="${h(title)}">
      <thead><tr>${Object.values(columns).map(label => `<th scope="col">${h(label)}</th>`).join('')}${isEmo ? '<th scope="col">判定値</th>' : ''}<th scope="col"></th></tr></thead>
      <tbody>${visible.map(index => { const row = rowData[index]; return `<tr>${Object.entries(columns).map(([key, label]) => {
        const path = `${name}.${index}.${key}`;
        const choices = key === 'category' ? Object.fromEntries(categories.map(x => [x, x])) : key === 'marker' ? emoMarkers :
          key === 'ability' ? { '': '指定なし', ...(extraGame()?.abilities ?? emoAbilities) } : null;
        const numeric = isSkill && (!isEmo || key === 'level' || key === 'target') && key !== 'name';
        const boolean = ['consumed', 'hidden', 'titus', 'revealed', 'fused'].includes(key) || name === 'insane.relationships' && key === 'secret' ||
          name === 'shinobigami.relations' && ['location', 'secret', 'ougi'].includes(key);
        return `<td>${choices ? `<select data-field="${path}" aria-label="${h(label)}">${options(choices, row[key])}</select>` :
          boolean ? `<input type="checkbox" aria-label="${h(label)}" data-field="${path}" ${row[key] ? 'checked' : ''}>` :
            input(path, label, row[key], numeric ? 'number' : 'text')}</td>`;
      }).join('')}${isEmo ? `<td class="target-number" data-emo-target="${index}">${h(emoTarget(row, sheet.abilities) ?? '—')}</td>` : ''}
        <td>${button('remove-row', '×', 'quiet danger', `data-table="${name}" data-index="${index}" aria-label="${h(title)}の行を削除"`)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="help">該当する項目がありません。</p>'}
  </section>`;
}

function extraFields(title, columns, numeric = false) {
  return `<section class="panel"><h3>${h(title)}</h3><div class="grid">
    ${Object.entries(columns).map(([key, label]) => {
      const path = sheet.system + '.' + key;
      const value = sheet[sheet.system][key];
      if (path === 'insane.version') {
        const versions = { '基本ルールブック': '基本ルールブック', '新書版': '新書版' };
        return `<label class="field"><span>${h(label)}</span><select data-field="${path}">${options(versions, value || '基本ルールブック')}</select></label>`;
      }
      return key === 'introduction' ? area(path, label, value, 3) : field(path, label, value, numeric ? 'number' : 'text');
    }).join('')}
    </div></section>`;
}

function extraSection(section) {
  return (section.fields ? extraFields(section.title, section.fields) : '') + Object.entries(section.tables)
    .map(([key, { title, columns }]) => table(sheet.system + '.' + key, title, columns, sheet[sheet.system][key])).join('');
}

function emoSkillPanel() {
  const visible = sheet.skills.flatMap((row, index) => !acquiredOnly || row.level || !row.id ? [index] : []);
  return `<section class="panel"><div class="grid grid-2">
    ${field('emoklore.skillBonus', '技能ポイント補正', sheet.emoklore.skillBonus, 'number')}
    <label class="option-line"><input type="checkbox" id="acquired-only" ${acquiredOnly ? 'checked' : ''}>取得済み・独自技能を表示</label>
    </div><p class="help" data-skill-points></p></section>${table('skills', '技能一覧', emoSkillFields, sheet.skills, button('add-specialty', '＋ 専門分野', 'quiet') + button('emo-defaults', '基本技能を補う', 'quiet'), visible)}`;
}

function resonancePanel() {
  const game = sheet.emoklore;
  return `${statusPanel(['共鳴'])}<section class="panel"><h3>共鳴感情</h3><div class="grid">
    ${Object.entries(emotions).map(([key, label]) => field('emoklore.emotions.' + key, label, game.emotions[key])).join('')}
    ${field('emoklore.permanent', '永久共鳴', game.permanent, 'number')}</div></section>
    ${table('emoklore.echoes', '残響', echoFields, game.echoes)}`;
}

function lookup(path) {
  return path.split('.').reduce((value, key) => value[key], sheet);
}

function shinobiFlag(action, label, checked, attrs = '') {
  return `<label class="option-line"><input type="checkbox" ${attrs} data-game-toggle="${action}" ${checked ? 'checked' : ''}>${h(label)}</label>`;
}

function shinobiMatrixPanel() {
  const s = sheet.shinobigami;
  const learned = new Map(s.learned.map(row => [row.id, row]));
  return `<section class="panel"><div class="panel-head"><h3>特技表</h3><span class="help">習得 ${s.learned.length}件</span></div>
    <div class="table-scroll"><table class="matrix" aria-label="シノビガミ特技表"><thead><tr><th></th>${shinobiCategories.map((category, i) =>
      `<th scope="col">${h(category)}${shinobiFlag('damage', '生命力喪失', s.damaged.includes(i), `data-index="${i}"`)}</th>`).join('')}</tr></thead>
    <tbody>${shinobiMatrix.map((row, y) => `<tr><th scope="row">${y + 2}</th>${row.map((name, x) => {
      const id = shinobiId(y, x);
      const training = learned.get(id);
      const target = shinobiTarget(s, y, x);
      return `<td class="${s.damaged.includes(x) ? 'damaged' : ''}"><button class="matrix-skill${training ? ' learned' : ''}" type="button" data-action="learn-skill" data-id="${id}" aria-pressed="${!!training}">
        <strong>${h(name)}</strong><small>${target ?? '—'}</small></button></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="gap-options">
    ${shinobiCategories.slice(0, 5).map((category, i) => shinobiFlag('gap', category + '・' + shinobiCategories[i + 1] + 'の間を埋める', s.gaps.includes(i), `data-index="${i}"`)).join('')}
    ${shinobiFlag('wrapColumns', '左右の端を接続（魔界工学）', s.wrapColumns)}
    ${shinobiFlag('wrapGap', '左右端のギャップを埋める', s.wrapGap)}
    ${shinobiFlag('wrapRows', '上下の端を接続（木蓮）', s.wrapRows)}
    </div></section>
    ${s.learned.length ? `<section class="panel"><h3>習得特技の状態</h3><div class="grid grid-2">${s.learned.map(training => {
      const [y, x] = cellCoords(training.id);
      return `<div class="training-row"><strong>${h(shinobiMatrix[y][x])}</strong>
        ${shinobiFlag('hideSkill', '秘匿', training.hidden, `data-id="${training.id}"`)}
        ${shinobiFlag('disableSkill', '使用不可', training.disabled, `data-id="${training.id}"`)}</div>`;
    }).join('')}</div></section>` : ''}`;
}

function shinobiNinjaPanel() {
  const game = sheet.shinobigami;
  return table('shinobigami.ninpo', '忍法', shinobiNinpo, game.ninpo)
    + table('shinobigami.ougi', '奥義', shinobiOugi, game.ougi)
    + table('shinobigami.tools', '忍具', shinobiTools, game.tools)
    + table('shinobigami.backgrounds', '背景', shinobiBackgrounds, game.backgrounds);
}

function shinobiScenarioPanel() {
  const game = sheet.shinobigami;
  return `<section class="panel"><h3>シナリオ情報</h3><div class="grid grid-2">
    ${Object.entries(shinobiScenario).map(([key, label]) => ['mission', 'introduction'].includes(key)
      ? area('shinobigami.' + key, label, game[key], 3) : field('shinobigami.' + key, label, game[key])).join('')}
    </div></section>` + table('shinobigami.relations', '人物関係', shinobiRelations, game.relations);
}

function notesPanel() {
  return `<section class="panel"><h3>記録</h3><div class="grid grid-2">
    ${area('background', '背景・通過シナリオ', sheet.background)}${area('memo', 'メモ', sheet.memo)}
    ${area('privateMemo', ['shinobigami', 'insane'].includes(sheet.system) ? '秘密・秘匿メモ（PC内のみ）' : '秘匿メモ（PC内のみ）', sheet.privateMemo)}
    ${area('palette', '追加チャットパレット', sheet.palette)}
  </div></section>`;
}

function renderMain() {
  if (!sheet) {
    main.innerHTML = `<section class="empty"><span class="brand-icon" aria-hidden="true"><i></i><i></i><i></i></span>
      <h2>${loadError ? 'ライブラリーを開けません' : sheets.length ? '探索者を選択' : '探索者をこのPCに保管'}</h2>
      <p>${h(loadError || (sheets.length ? '一覧から探索者を選ぶと、キャラクターシートを開けます。'
        : 'クトゥルフ神話TRPGやエモクロアなどのキャラクターシートを取り込み・編集できます。'))}</p>
      <div class="actions">${button('import', '既存シートを取り込む', 'primary')}${button('new', '空のシートを作る')}</div></section>`;
    return;
  }
  const panels = {
    profile: profilePanel, abilities: abilityPanel, notes: notesPanel,
    skills: () => sheet.system === 'emoklore' ? emoSkillPanel() : table('skills', '技能一覧', skillFields, sheet.skills, button('sum-skills', '配分から合計を計算', 'quiet')),
    resonance: resonancePanel, ninja: shinobiNinjaPanel, scenario: shinobiScenarioPanel,
    equipment: () => table('weapons', '武器', weaponFields, sheet.weapons) + table('possessions', '所持品', itemFields, sheet.possessions)
      + `<section class="panel">${area('money', '収入と財産', sheet.money, 3)}</section>`,
  };
  main.innerHTML = `<section class="sheet-head">
    ${avatar(sheet)}
    <div class="sheet-title"><span class="edition" id="sheet-edition">${h(ruleName(sheet))}</span>
    <h2 id="sheet-name">${h(sheet.name || '新規探索者')}</h2><p>${h(sources[sheet.source?.kind] || sources.local)}</p></div>
    <div class="actions">
      ${button('favorite', sheet.favorite ? '★' : '☆', sheet.favorite ? 'secondary star' : 'secondary', `aria-label="お気に入り" aria-pressed="${sheet.favorite}"`)}
      ${button('export', '出力')}${button('save', '保存', 'primary')}
    </div>
    </section>
    <nav class="tabs" aria-label="シートの項目" role="tablist">${Object.entries(sheetTabs()).map(([key, label]) =>
      button('tab', label, '', `role="tab" aria-selected="${tab === key}" aria-controls="editor" data-tab="${key}"`)).join('')}</nav>
    <div id="editor" role="tabpanel" aria-label="${sheetTabs()[tab]}">${extraGame()?.sections[tab] ? extraSection(extraGame().sections[tab]) : panels[tab]()}</div>
    <div class="edit-foot"><span id="save-state"></span>
    ${sheet.id ? button('duplicate', '複製', 'quiet') + button('download-one', 'シートをダウンロード', 'quiet') + button('delete', '削除', 'quiet danger') : ''}</div>`;
  renderSaved();
  updateGameFigures();
}

function renderSaved() {
  const label = document.querySelector('#save-state');
  if (label) label.textContent = dirty || !sheet.id ? '未保存' : `保存済み · ${new Date(sheet.updatedAt).toLocaleString('ja-JP')}`;
}

function updateGameFigures() {
  if (sheet.system === 'coc') {
    const values = main.querySelectorAll('[data-coc-value]');
    if (!values.length) return;
    const figures = cocFigures(sheet);
    for (const cell of values) {
      const value = cell.dataset.cocValue.split('.').reduce((object, key) => object[key], figures);
      cell.textContent = value === '' || value == null ? '—' : value;
    }
    for (const field of main.querySelectorAll('[data-field^="coc.remaining."]')) {
      const key = field.dataset.field.split('.').at(-1);
      field.placeholder = figures.status[key === 'luck' ? '幸運' : key].value ?? '—';
    }
    main.querySelector('[data-field="coc.moveBonus"]')?.setAttribute('placeholder', '0');
    return;
  }
  if (sheet.system !== 'emoklore') return;
  const game = sheet.emoklore;
  const used = Object.keys(emoAbilities).filter(key => key !== 'fortune').reduce((sum, key) => sum + (sheet.abilities[key] ?? 0), 0);
  const cost = sheet.skills.filter(skill => skill.marker !== 'base').reduce((sum, skill) => sum + ([0, 1, 5, 15][skill.level] ?? 0), 0);
  const abilityTotal = main.querySelector('[data-ability-total]');
  const skillTotal = main.querySelector('[data-skill-points]');
  const derived = main.querySelector('[data-emo-vitals]');
  if (abilityTotal) abilityTotal.textContent = `配分 ${used} / ${25 + (game.abilityBonus ?? 0)}`;
  if (skillTotal) skillTotal.textContent = `技能ポイント ${cost} / ${30 + (game.skillBonus ?? 0)}。判定値は参照能力と技能Lvから計算します。`;
  if (derived) {
    const scores = emoVitals(sheet.abilities);
    derived.textContent = `自動計算の上限 · HP ${scores.HP ?? '—'} / MP ${scores.MP ?? '—'}。現在値と上限は個別に設定できます。`;
  }
  for (const label of main.querySelectorAll('[data-emo-target]')) {
    label.textContent = emoTarget(sheet.skills[label.dataset.emoTarget], sheet.abilities) ?? '—';
  }
}

function selectSheet(value, unsaved = false) {
  sheet = value ? { ...value, ...normalize(value) } : null;
  dirty = unsaved;
  acquiredOnly = false;
  tab = 'profile';
  renderLibrary();
  renderMain();
}

function discard() {
  return !dirty || window.confirm('未保存の変更を破棄しますか？');
}

function showDialog(title, markup, buttons = '') {
  cancelBulkImport();
  content.innerHTML = `<header class="dialog-header"><h2 id="dialog-title">${h(title)}</h2>${button('close', '閉じる', 'quiet')}</header>
    <div class="dialog-body">${markup}</div>${buttons ? `<footer class="dialog-actions actions">${buttons}</footer>` : ''}`;
  if (!dialog.open) dialog.showModal();
}

function showImport() {
  preview = [];
  showDialog('キャラクターシートを取り込む', `
    <div class="actions">${button('import-iachara', 'いあきゃらから一括取り込み')}${button('import-charash', 'キャラッシュから一括取り込み')}</div>
    <label class="field"><span>公開シートURL</span><input id="import-url" type="url" placeholder="https://…"></label>
    <label class="field"><span>シートファイル・駒JSON・バックアップ</span><input id="import-file" type="file" class="file" multiple accept=".txt,.json,.js,.zip"></label>
    <p class="help">キャラッシュは公開URL・JSON・ZIPに対応します。エモクロアはTXTも取り込めます。</p>
    <label class="field"><span>出力テキストまたは駒JSON</span><textarea id="import-text" rows="5" placeholder="サイトでコピーした出力を貼り付け"></textarea></label>
    <label class="field"><span>出力データからシステムを判別できない場合</span><select id="import-edition">${options(ruleOptions, '6')}</select></label>
    <div id="dialog-result" class="result" aria-live="polite"></div>`,
  button('preview-import', '内容を読み込む', 'primary') + button('finish-import', 'ライブラリーに追加', 'secondary', 'hidden'));
}

const bulkSiteNames = { iachara: 'いあきゃら', charash: 'キャラッシュ' };
const importBrowsers = { auto: '自動選択（推奨）', chrome: 'Google Chrome', msedge: 'Microsoft Edge', firefox: 'Firefox', default: 'OSの既定のブラウザー' };
let activeBulkImport;

function cancelBulkImport() {
  if (!activeBulkImport) return;
  const { site } = activeBulkImport;
  activeBulkImport = null;
  void request(`import/${site}/cancel`, 'POST', {}).catch(() => {});
}

function showBulkImport(site) {
  const name = bulkSiteNames[site];
  const systems = site === 'charash' ? 'エモクロア、ガイアケア、クトゥルフ6版・7版、10_st（ロスト）のシートが対象です。' : '6版・7版の自分のシートが対象です。';
  const title = site === 'iachara' ? 'いあきゃらのマイページから一括取り込み' : name + 'から一括取り込み';
  showDialog(title, `
    <p>ブラウザーで${name}にログインすると、キャラ一覧を自動で読み込みます。</p>
    <p class="help">${systems} 登録済みのシートはスキップします。</p>
    <label class="field"><span>ログイン用ブラウザー</span><select id="bulk-import-browser">${options(importBrowsers, 'auto')}</select></label>
    <div class="actions">${button('watch-import', 'ログイン用ブラウザーを開く', 'primary', `data-site="${site}"`)}</div>
    <div id="dialog-result" class="result" aria-live="polite"></div>`,
  button('import', '取り込みに戻る', 'quiet') + button('finish-' + site + '-import', 'ライブラリーに追加', 'primary', 'hidden'));
}

function showBulkPreview(site, { sheets: candidates, skipped, failed, characters }) {
  const summary = [`追加予定 ${candidates.length}件`, `登録済み ${skipped}件`];
  if (characters != null) summary.unshift(`キャラクター一覧 ${characters}人`);
  if (failed) summary.push(site === 'charash' ? `対象のシートを取得できなかったキャラクター ${failed}人` : `読み込めなかったシート ${failed}件`);
  const counts = new Map();
  if (site === 'charash') for (const row of candidates) {
    const rule = ruleName(row);
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
  }
  const names = candidates.slice(0, 20).map(row => site === 'charash'
    ? `${row.name}  ·  ${ruleName(row)}`
    : `${row.name}  ·  ${row.edition}版  ·  技能 ${row.skills}件`);
  if (candidates.length > 20) names.push(`ほか ${candidates.length - 20}件`);
  const breakdown = [...counts].map(([rule, count]) => `${rule} ${count}件`).join('  ·  ');
  setResult([summary.join('  ·  '), breakdown, ...names].filter(Boolean).join('\n'), failed > 0);
  content.querySelector(`[data-action="finish-${site}-import"]`).hidden = !candidates.length;
}

async function watchImport(site, target) {
  if (activeBulkImport) return;
  const flow = { site };
  activeBulkImport = flow;
  const selection = content.querySelector('#bulk-import-browser');
  selection.disabled = true;
  target.disabled = true;
  setResult('ブラウザーでログインしてください。完了するとキャラ一覧を自動で読み込みます。');
  try {
    const result = await request(`import/${site}/watch`, 'POST', { browser: selection.value });
    if (activeBulkImport !== flow) return;
    if (result.manual) setResult('サイトから書き出したファイルを取り込むか、別のブラウザーを選んでください。');
    else if (!result.cancelled) showBulkPreview(site, result);
    if (!result.sheets?.length) activeBulkImport = null;
  } catch (error) {
    if (activeBulkImport !== flow) return;
    activeBulkImport = null;
    setResult(error.message, true);
  } finally {
    if (activeBulkImport !== flow) {
      selection.disabled = false;
      target.disabled = false;
    }
  }
}

function download(name, value) {
  downloadBlob(name, new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }));
}

function downloadBlob(name, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const backup = items => ({ format: backupFormat, version: 1, sheets: items });

function setResult(text, error = false) {
  const area = document.querySelector('#dialog-result');
  if (!area) { notify(text, error); return; }
  area.textContent = text;
  area.classList.toggle('error', error);
}

const keyboardModifier = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+';
const quitBrowserShortcut = keyboardModifier === '⌘' ? '⌘Q' : 'Alt+F4';

function showCharashBatchExport() {
  charashBatchZip = '';
  const candidates = sheets.filter(row => row.system === 'coc' || row.system == null).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  showDialog('キャラッシュへ一括出力', candidates.length ? `
    <fieldset id="charash-batch-fields" class="batch-fields">
      <label class="field"><span>保存済みのクトゥルフ6版・7版</span><input id="charash-batch-search" type="search" placeholder="探索者名で検索"></label>
      <label class="option-line"><input id="charash-batch-all" type="checkbox">表示中のシートをすべて選択</label>
      <div class="batch-sheet-list">${candidates.map(row => `<label class="batch-sheet-row">
        <input type="checkbox" data-charash-sheet value="${h(row.id)}"${row.id === sheet?.id ? ' checked' : ''}>
        <span>${h(row.name)}</span><small>${row.edition === 7 ? '7版' : '6版'}</small></label>`).join('')}</div>
      <label class="option-line"><input id="charash-batch-memo" type="checkbox">背景・メモも出力する</label>
      <label class="option-line"><input id="charash-batch-portrait" type="checkbox" checked>立ち絵も出力する</label>
    </fieldset>
    <p id="charash-batch-count" class="help" aria-live="polite"></p>
    <div id="dialog-result" class="result" aria-live="polite"></div>`
    : '<p>保存済みのクトゥルフ6版・7版のシートがありません。</p>', candidates.length
    ? button('charash-batch-zip', '取り込み用ZIPを保存', 'secondary', 'hidden') + button('charash-batch-send', '確認画面に送る', 'primary') : '');
  if (candidates.length) updateCharashBatchSelection();
}

function updateCharashBatchSelection() {
  const query = content.querySelector('#charash-batch-search').value.trim().normalize('NFKC').toLocaleLowerCase();
  const choices = [...content.querySelectorAll('[data-charash-sheet]')];
  for (const choice of choices) {
    const row = choice.closest('label');
    row.hidden = !row.textContent.normalize('NFKC').toLocaleLowerCase().includes(query);
  }
  const visible = choices.filter(choice => !choice.closest('label').hidden);
  const selected = choices.filter(choice => choice.checked).length;
  const selectAll = content.querySelector('#charash-batch-all');
  selectAll.checked = visible.length > 0 && visible.every(choice => choice.checked);
  selectAll.indeterminate = !selectAll.checked && visible.some(choice => choice.checked);
  selectAll.disabled = !visible.length;
  content.querySelector('#charash-batch-count').textContent = `${selected}件を選択（1回につき${charashFileLimit}件まで）`;
  content.querySelector('[data-action="charash-batch-send"]').disabled = !selected || selected > charashFileLimit;
}

async function sendCharashBatch() {
  const fields = content.querySelector('#charash-batch-fields');
  const ids = [...fields.querySelectorAll('[data-charash-sheet]:checked')].map(input => input.value);
  if (!ids.length || ids.length > charashFileLimit) throw new Error(`出力するシートを1〜${charashFileLimit}件選んでください。`);
  const zipButton = content.querySelector('[data-action="charash-batch-zip"]');
  charashBatchZip = '';
  zipButton.hidden = true;
  fields.disabled = true;
  setResult('キャラッシュの確認画面を開いています…');
  try {
    const result = await request('export/charash/open', 'POST', {
      ids, includeMemo: fields.querySelector('#charash-batch-memo').checked,
      includePortrait: fields.querySelector('#charash-batch-portrait').checked,
    });
    if (result.login) {
      setResult(`キャラッシュにログインし、一覧が表示されたらログイン用ブラウザーを終了（${quitBrowserShortcut}）して、もう一度「確認画面に送る」を押してください。`);
    } else if (result.manual) {
      charashBatchZip = result.zip;
      zipButton.hidden = !charashBatchZip;
      setResult('既定のブラウザーでキャラッシュを開きました。取り込み用ZIPを保存し、キャラッシュのインポートで選んでください。');
    } else {
      setResult(`取り込み可能 ${result.ready} / ${result.total} 件、エラー ${result.failed} 件。キャラッシュの確認画面で取り込み先と内容を確認できます。`, result.failed > 0 || !result.ready);
    }
  } finally {
    fields.disabled = false;
  }
}

const exportHelp = {
  ccfolia: `駒をコピーし、ココフォリアのルームで盤面をクリックして ${keyboardModifier}V で貼り付けます。`,
  hokanjo: '連携ブラウザーで新規作成フォームに入力します。入力内容と公開範囲を確認し、保管所で「新規保存」してください。',
  iachara: '連携ブラウザーでログインし、同じ版の「キャラを作る」を押します。編集画面が開いたら、ここで「編集画面に反映」を押し、いあきゃらで保存してください。サイトの新規作成操作で空のシートが作成されます。',
  charaeno: '連携ブラウザーでログインします。新規作成画面に自動反映されなかった場合は、ここで「編集画面に反映」を押します。内容を確認し、Charaenoで保存してください。',
  charash: '保存したファイルを、キャラッシュのキャラクター一覧の歯車にある「インポート」で選んでください。',
  shinobi: 'キャラクターシート倉庫の新規作成フォームに入力します。連携ブラウザーで内容と公開範囲を確認し、秘匿項目を含める場合は秘匿情報閲覧パスを設定して「登録」を押してください。',
  insane: 'キャラクターシート倉庫の新規作成フォームに入力します。秘密・狂気・秘匿特技はPC内に残ります。',
  dx3: 'キャラクターシート倉庫の新規作成フォームに入力します。倉庫側の自動計算結果はフォームで確認してください。',
};

function showExport() {
  const piece = destination === 'ccfolia';
  const file = destination === 'charash';
  const direct = file && sheet.system === 'coc';
  const ninja = destination === 'shinobi';
  const warehouse = destination === 'insane' || destination === 'dx3';
  const canUpdate = file && !!charashToken(sheet.source.url);
  showDialog('キャラクターシートを出力', `<div class="export-destinations" aria-label="出力先">${Object.entries(destinations[sheet.system]).map(([key, label]) =>
    button('destination', label, 'secondary', `data-site="${key}" aria-pressed="${key === destination}"`)).join('')}</div>
    <p class="help">${h(direct ? '既定のブラウザーで、キャラッシュのインポート確認画面にシートを反映します。' : exportHelp[destination])}</p>
    ${!piece && !ninja && !file ? '<p class="help">数値の計算や項目は出力先の仕様に従います。</p>' : ''}
    <label class="option-line"><input type="checkbox" id="include-memo" ${includeMemo ? 'checked' : ''}>背景・メモも出力する</label>
    ${ninja ? `<label class="option-line"><input type="checkbox" id="include-secrets" ${includeSecrets ? 'checked' : ''}>秘匿特技・秘匿忍法・秘密・奥義・忍具を含める</label>` : ''}
    ${canUpdate ? `<label class="option-line"><input type="checkbox" id="charash-update" ${updateCharash ? 'checked' : ''}>参照URLの既存キャラクターを更新先にする</label>` : ''}
    ${file && sheet.portrait ? `<label id="portrait-export-new" class="option-line" ${updateCharash && canUpdate ? 'hidden' : ''}><input type="checkbox" id="charash-portrait" checked>立ち絵も出力する（ZIP）</label>` : ''}
    ${canUpdate && sheet.portrait ? `<label id="portrait-export-update" class="option-line" ${updateCharash ? '' : 'hidden'}><input type="checkbox" id="charash-replace-portrait">更新先の画像をこの立ち絵で置き換える（差分画像も含む）</label>` : ''}
    ${file ? '<a href="https://charash.jp/" target="_blank" rel="noopener noreferrer">キャラッシュを開く ↗</a>' : ''}
    <div id="dialog-result" class="result" aria-live="polite"></div>
    ${piece ? '<label class="field"><span>駒データ</span><textarea id="piece-json" rows="7" readonly></textarea></label>' : ''}`,
  piece ? button('piece-file', 'JSONを保存') + button('piece-copy', '駒をコピー', 'primary')
    : file ? button('charash-file', 'キャラッシュ用ファイルを保存', direct ? 'secondary' : 'primary')
      + (direct ? button('charash-batch', '複数シートを選ぶ') + button('export-open', 'キャラッシュに直接出力', 'primary') : '')
      : (ninja ? button('shinobi-file', '倉庫形式JSONを保存') : warehouse ? button('extra-warehouse-file', '倉庫形式JSONを保存') :
        destination === 'hokanjo' ? '' : button('export-apply', '編集画面に反映'))
        + button('export-open', '連携ブラウザーを開く', 'primary'));
  renderPiece();
}

function renderPiece() {
  const textarea = document.querySelector('#piece-json');
  if (textarea) textarea.value = JSON.stringify(currentPiece(), null, 2);
}

let paletteTemplates = {};
const paletteDrafts = new Map();

function currentPiece() {
  return ccfolia(normalize(sheet), includeMemo, paletteTemplates[ruleKey(sheet)]);
}

async function showPaletteSettings() {
  paletteTemplates = await request('settings/palettes');
  paletteDrafts.clear();
  showDialog('チャットパレット設定', `
    <label class="field"><span>ゲームシステム</span><select id="palette-rule">${options(ruleOptions, sheet ? ruleKey(sheet) : '6')}</select></label>
    <label class="field"><span>テンプレート</span><textarea id="palette-layout" rows="7" maxlength="30000" spellcheck="false"></textarea></label>
    <p id="palette-tags" class="help"></p>
    <label class="field"><span>自動判定行の書式</span><input id="palette-line" maxlength="500" spellcheck="false"></label>
    <p class="help"><code>{{判定式}}</code> と <code>{{項目名}}</code> が各能力値や技能の行に入ります。</p>
    <label class="field"><span id="palette-preview-label">プレビュー</span><textarea id="palette-preview" rows="6" readonly></textarea></label>
    <div id="dialog-result" class="result" aria-live="polite"></div>`,
  button('palette-reset', '初期値を読み込む', 'quiet') + button('palette-save', 'このシステムの設定を保存', 'primary'));
  loadPaletteDraft();
}

function renderPalettePreview() {
  const rule = content.querySelector('#palette-rule').value;
  const template = { layout: content.querySelector('#palette-layout').value, line: content.querySelector('#palette-line').value };
  paletteDrafts.set(rule, template);
  const sample = sheet && ruleKey(sheet) === rule ? sheet : sheets.find(item => ruleKey(item) === rule);
  content.querySelector('#palette-preview-label').textContent = sample ? `プレビュー · ${sample.name}` : 'プレビュー';
  content.querySelector('#palette-preview').value = ccfolia(normalize(sample ?? blank(rule)), false, template).data.commands;
  return template;
}

function loadPaletteDraft(reset = false) {
  const rule = content.querySelector('#palette-rule').value;
  const defaults = defaultPaletteTemplate(rule);
  const next = reset ? defaults : paletteDrafts.get(rule) ?? paletteTemplates[rule] ?? defaults;
  content.querySelector('#palette-layout').value = next.layout;
  content.querySelector('#palette-line').value = next.line;
  content.querySelector('#palette-tags').textContent = [...defaults.layout.split('\n'), '{{キャラクター名}}', '{{ゲームシステム}}'].join('　');
  setResult('');
  renderPalettePreview();
}

async function save() {
  if (!sheet.name.trim()) {
    tab = 'profile';
    renderMain();
    main.querySelector('[data-field="name"]').focus();
    throw new Error('探索者名を入力してください。');
  }
  const value = await request('sheets' + (sheet.id ? '/' + sheet.id : ''), sheet.id ? 'PUT' : 'POST', normalizeDraft());
  sheets = [...sheets.filter(item => item.id !== value.id), value];
  sheet = structuredClone(value);
  dirty = false;
  renderLibrary();
  renderMain();
  notify('このPCに保存しました。');
}

function normalizeDraft() {
  return { ...normalize(sheet), revision: sheet.revision, tags: Array.isArray(sheet.tags) ? sheet.tags : sheet.tags.split(/[\s,、]+/u) };
}

async function decode(file) {
  if (file.size > 30_000_000) throw new Error('ファイルが大きすぎます。');
  const buffer = await file.arrayBuffer();
  if (/\.zip$/i.test(file.name)) {
    const reader = new FileReader();
    const zip = await new Promise((resolve, reject) => {
      reader.addEventListener('load', () => resolve(String(reader.result).split(',')[1]));
      reader.addEventListener('error', reject);
      reader.readAsDataURL(file);
    });
    return { zip };
  }
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buffer) }; }
  catch { return { text: new TextDecoder('shift_jis').decode(buffer) }; }
}

async function previewImport() {
  const url = document.querySelector('#import-url').value.trim();
  const text = document.querySelector('#import-text').value.trim();
  const files = [...document.querySelector('#import-file').files];
  const rule = document.querySelector('#import-edition').value;
  const complete = content.querySelector('[data-action="finish-import"]');
  complete.hidden = true;
  preview = [];
  const values = [...(url ? [{ url }] : []), ...(text ? [{ text }] : []), ...await Promise.all(files.map(decode))];
  if (!values.length) throw new Error('URL、ファイル、またはテキストを指定してください。');
  setResult('シートを読み込んでいます…');
  const results = await Promise.allSettled(values.map(value => request('import', 'POST', { ...value, rule })));
  const errors = results.flatMap((result, index) => result.status === 'rejected' ? [`${index + 1}件目 · ${result.reason.message}`] : []);
  preview = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  complete.hidden = !preview.length;
  const names = preview.slice(0, 20).map(row => {
    const game = row.system === 'coc' ? row.edition + '版' : ruleName(row);
    const details = row.system === 'shinobigami' ? `習得特技 ${row.shinobigami.learned.length}件` :
      row.system === 'insane' ? `特技 ${row.insane.talents.length}件・アビリティ ${row.insane.powers.length}件` :
      row.system === 'dx3' ? `技能 ${row.dx3.talents.length}件・エフェクト ${row.dx3.powers.length}件` :
      row.system === 'gaiacare' ? `技能 ${row.gaiacare.talents.length}件` :
      row.system === '10_st' ? `武器 ${row['10_st'].weapons.length}件` :
      `技能 ${row.system === 'emoklore' ? row.skills.filter(skill => skill.level).length : row.skills.length}件`;
    return `${row.name}  ·  ${game}  ·  ${details}`;
  });
  if (preview.length > 20) names.push(`ほか ${preview.length - 20}件`);
  setResult([...names, ...errors].join('\n') || '取り込めるキャラクターがありません。', !!errors.length);
}

async function siteExport(action) {
  const value = normalizeDraft();
  if (destination !== 'shinobi' || !includeSecrets) delete value.privateMemo;
  if (destination !== 'charash') delete value.source.original;
  if (destination !== 'charash') delete value.portrait;
  setResult('連携ブラウザーを確認しています…');
  const result = await request(`export/${destination}/${action}`, 'POST', { sheet: value, includeMemo, includeSecrets, ...charashImageOptions() });
  if (result.manual) {
    setResult(destination === 'charash'
      ? '既定のブラウザーでキャラッシュを開きました。「キャラッシュ用ファイルを保存」からサイトで取り込めます。'
      : '既定のブラウザーで出力先を開きました。このブラウザーではフォームへの自動反映はできません。');
    return;
  }
  if (destination === 'charash') {
    setResult(result.login
      ? `キャラッシュにログインし、一覧が表示されたらログイン用ブラウザーを終了（${quitBrowserShortcut}）して、もう一度「キャラッシュに直接出力」を押してください。`
      : result.ready ? 'キャラッシュのインポート確認画面に反映しました。ブラウザーで取り込み先と内容を確認できます。'
        : 'キャラッシュのインポート確認画面で詳細を確認してください。', !result.login && !result.ready);
    return;
  }
  if (result.unmatchedSkills) {
    setResult(`編集画面に反映しました。倉庫の特技表で見つからなかった特技が${result.unmatchedSkills}件あります。連携ブラウザーで確認してください。`);
    return;
  }
  setResult(result.applied ? '編集画面に反映しました。連携ブラウザーで内容を確認して保存してください。'
    : destination === 'iachara' ? `${sheet.edition}版の新規編集画面を開いたら「編集画面に反映」を押してください。`
      : 'Charaenoにログインしたら「編集画面に反映」を押してください。');
}

function charashImageOptions() {
  const replacePortrait = content.querySelector('#charash-replace-portrait')?.checked === true;
  return { updateCharash, replacePortrait, includePortrait: updateCharash ? replacePortrait : content.querySelector('#charash-portrait')?.checked === true };
}

async function saveCharashFile() {
  const file = await request('export/charash/file', 'POST', { sheet: normalizeDraft(), includeMemo, ...charashImageOptions() });
  if (file.base64) {
    downloadBlob(sheet.name + '.charash.zip', new Blob([Uint8Array.from(atob(file.base64), char => char.charCodeAt(0))], { type: 'application/zip' }));
  } else {
    downloadBlob(sheet.name + '.charash.json', new Blob([file.text], { type: 'application/json;charset=utf-8' }));
  }
}

async function perform(target) {
  const { action, id, table: kind, index, tab: section, site } = target.dataset;
  switch (action) {
    case 'palette-settings': await showPaletteSettings(); break;
    case 'palette-reset': loadPaletteDraft(true); break;
    case 'palette-save': {
      const rule = content.querySelector('#palette-rule').value;
      paletteTemplates = await request('settings/palettes/' + rule, 'PUT', renderPalettePreview());
      setResult('このゲームシステムのテンプレートを保存しました。');
      break;
    }
    case 'new':
      if (!discard()) return;
      showDialog('キャラクターを新規作成', `<label class="field"><span>ゲームシステム</span><select id="new-edition">${options(ruleOptions, '6')}</select></label>`, button('create-draft', 'シートを作成', 'primary'));
      break;
    case 'create-draft':
      selectSheet(blank(document.querySelector('#new-edition').value), true);
      dialog.close();
      main.querySelector('[data-field="name"]').focus();
      break;
    case 'select':
      if (id !== sheet?.id && discard()) selectSheet(sheets.find(item => item.id === id));
      break;
    case 'tab':
      tab = section;
      renderMain();
      main.querySelector('[aria-selected="true"]').focus();
      break;
    case 'roll-abilities': {
      if (Object.values(sheet.coc.base).some(value => value != null)
        && !window.confirm('入力済みの基本値をまとめて振り直しますか？ 増加分・一時的な補正は保持されます。')) break;
      const rolled = rollCocBase(sheet.edition);
      Object.assign(sheet.coc.base, rolled);
      for (const [key, value] of Object.entries(rolled)) main.querySelector(`[data-field="coc.base.${key}"]`).value = value;
      dirty = true;
      renderSaved();
      updateGameFigures();
      notify('基本値をまとめて振りました。');
      break;
    }
    case 'add-row': {
      const items = lookup(kind);
      items.push(kind === 'skills' ? (sheet.system === 'emoklore'
        ? { id: null, name: '', marker: 'custom', level: 1, ability: '', abilityAuto: false }
        : { name: '', category: 'その他' }) : { name: '' });
      dirty = true;
      renderMain();
      const key = kind === 'emoklore.echoes' ? 'scenario' : 'name';
      main.querySelector(`[data-field="${kind}.${items.length - 1}.${key}"]`)?.focus();
      break;
    }
    case 'remove-row':
      lookup(kind).splice(Number(index), 1);
      dirty = true;
      renderMain();
      break;
    case 'emo-defaults': {
      const known = new Set(sheet.skills.map(row => row.id));
      sheet.skills.push(...emoSkillDefaults().filter(row => !known.has(row.id)));
      acquiredOnly = false;
      dirty = true;
      renderMain();
      break;
    }
    case 'add-specialty': {
      const candidates = emoSkillDefaults().filter(row => row.marker !== 'base');
      showDialog('専門分野つき技能を追加', `<label class="field"><span>技能</span><select id="emo-specialty-id">
        ${options(Object.fromEntries(candidates.map(row => [row.id, row.name])), 'expertise')}</select></label>
        <label class="field"><span>専門分野</span><input id="emo-specialty-name"></label><div id="dialog-result" class="result"></div>`, button('save-specialty', '追加', 'primary'));
      break;
    }
    case 'save-specialty': {
      const name = document.querySelector('#emo-specialty-name').value.trim();
      const base = emoSkillDefaults().find(row => row.id === document.querySelector('#emo-specialty-id').value);
      if (!name || !base) throw new Error('技能と専門分野を指定してください。');
      sheet.skills.push({ ...base, specialty: name, level: 1 });
      dirty = true;
      dialog.close();
      renderMain();
      break;
    }
    case 'learn-skill': {
      const skills = sheet.shinobigami.learned;
      const index = skills.findIndex(row => row.id === id);
      if (index >= 0) skills.splice(index, 1);
      else skills.push({ id, hidden: false, disabled: false });
      dirty = true;
      renderMain();
      main.querySelector(`[data-action="learn-skill"][data-id="${id}"]`)?.focus();
      break;
    }
    case 'sum-skills':
      for (const row of sheet.skills) if (Object.keys(skillFields).slice(3).some(key => number(row[key]) != null)) row.value = pointTotal(row);
      dirty = true;
      renderMain();
      break;
    case 'favorite':
      sheet.favorite = !sheet.favorite;
      dirty = true;
      renderMain();
      break;
    case 'remove-portrait':
      sheet.portrait = '';
      dirty = true;
      renderMain();
      break;
    case 'save': await save(); break;
    case 'delete':
      if (!window.confirm(`「${sheet.name}」をライブラリーから削除しますか？`)) return;
      await request('sheets/' + sheet.id, 'DELETE', { revision: sheet.revision });
      sheets = sheets.filter(item => item.id !== sheet.id);
      selectSheet(findSheets()[0]);
      notify('シートを削除しました。');
      break;
    case 'duplicate':
      await request('sheets', 'POST', { ...normalizeDraft(), name: sheet.name + ' のコピー' }).then(value => {
        sheets.push(value);
        selectSheet(value);
      });
      notify('シートを複製しました。');
      break;
    case 'backup': download('探索者アーカイブ-' + new Date().toISOString().slice(0, 10) + '.json', backup(sheets)); break;
    case 'download-one': download(sheet.name + '.archive.json', backup([normalizeDraft()])); break;
    case 'import': showImport(); break;
    case 'preview-import': await previewImport(); break;
    case 'import-iachara': showBulkImport('iachara'); break;
    case 'import-charash': showBulkImport('charash'); break;
    case 'watch-import': void watchImport(site, target); break;
    case 'finish-import':
    case 'finish-iachara-import':
    case 'finish-charash-import': {
      const items = action === 'finish-import'
        ? await request('import/save', 'POST', { sheets: preview })
        : await request(`import/${action === 'finish-charash-import' ? 'charash' : 'iachara'}/save`, 'POST', {});
      activeBulkImport = null;
      sheets.push(...items);
      if (dirty) renderLibrary();
      else if (items.length) selectSheet(items[0]);
      dialog.close();
      notify(`${items.length}件の探索者を追加しました。`);
      break;
    }
    case 'export':
      if (!sheet.name.trim()) throw new Error('探索者名を入力してください。');
      destination = 'ccfolia';
      includeMemo = false;
      includeSecrets = false;
      updateCharash = false;
      showExport();
      break;
    case 'destination': destination = site; showExport(); break;
    case 'export-open': await siteExport('open'); break;
    case 'export-apply': await siteExport('apply'); break;
    case 'charash-batch': showCharashBatchExport(); break;
    case 'charash-batch-send': await sendCharashBatch(); break;
    case 'charash-batch-zip':
      if (charashBatchZip) downloadBlob('キャラッシュ一括取り込み.zip', new Blob([Uint8Array.from(atob(charashBatchZip), char => char.charCodeAt(0))], { type: 'application/zip' }));
      break;
    case 'charash-file': await saveCharashFile(); break;
    case 'shinobi-file': download(sheet.name + '.shinobigami.json', toShinobi(normalize(sheet), includeMemo, includeSecrets)); break;
    case 'extra-warehouse-file': download(sheet.name + '.' + sheet.system + '.json', toExtraWarehouse(normalize(sheet), includeMemo)); break;
    case 'piece-file': download(sheet.name + '.ccfolia.json', currentPiece()); break;
    case 'piece-copy': {
      const field = document.querySelector('#piece-json');
      try { await navigator.clipboard.writeText(field.value); setResult('駒データをクリップボードにコピーしました。'); }
      catch { field.focus(); field.select(); setResult(`駒データを選択しました。${keyboardModifier}C でコピーしてください。`); }
      break;
    }
    case 'close': dialog.close(); break;
  }
}

document.addEventListener('click', async event => {
  const target = event.target.closest('button[data-action]');
  if (!target || busy) return;
  busy = true;
  target.disabled = true;
  try { await perform(target); }
  catch (error) { if (dialog.open) setResult(error.message, true); else notify(error.message, true); }
  finally { target.disabled = target.dataset.action === 'watch-import' && !!activeBulkImport; busy = false; }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target === search || target === filter || target === stateFilter) { renderLibrary(); return; }
  if (target.id === 'palette-rule') { loadPaletteDraft(); return; }
  if (target.id === 'palette-layout' || target.id === 'palette-line') { renderPalettePreview(); setResult(''); return; }
  if (target.id === 'include-memo') { includeMemo = target.checked; renderPiece(); return; }
  if (target.id === 'include-secrets') { includeSecrets = target.checked; return; }
  if (target.id === 'charash-update') {
    updateCharash = target.checked;
    const fresh = content.querySelector('#portrait-export-new');
    const update = content.querySelector('#portrait-export-update');
    if (fresh) fresh.hidden = updateCharash;
    if (update) update.hidden = !updateCharash;
    return;
  }
  if (target.id === 'charash-batch-search') { updateCharashBatchSelection(); return; }
  if (['charash-batch-all', 'charash-batch-memo', 'charash-batch-portrait'].includes(target.id) || target.hasAttribute('data-charash-sheet')) {
    if (target.id === 'charash-batch-all') {
      for (const choice of content.querySelectorAll('.batch-sheet-row:not([hidden]) input')) choice.checked = target.checked;
    }
    charashBatchZip = '';
    content.querySelector('[data-action="charash-batch-zip"]').hidden = true;
    updateCharashBatchSelection();
    setResult('');
    return;
  }
  if (target.id === 'acquired-only') { acquiredOnly = target.checked; renderMain(); return; }
  if (target.dataset.gameToggle) {
    const kind = target.dataset.gameToggle;
    const s = sheet.shinobigami;
    if (kind === 'gap' || kind === 'damage') {
      const key = kind === 'gap' ? 'gaps' : 'damaged';
      const i = Number(target.dataset.index);
      s[key] = target.checked ? [...new Set([...s[key], i])] : s[key].filter(index => index !== i);
    } else if (kind === 'hideSkill' || kind === 'disableSkill') {
      const row = s.learned.find(item => item.id === target.dataset.id);
      row[kind === 'hideSkill' ? 'hidden' : 'disabled'] = target.checked;
    } else s[kind] = target.checked;
    dirty = true;
    renderMain();
    return;
  }
  if (!sheet || !target.dataset.field) return;
  const keys = target.dataset.field.split('.');
  const key = keys.pop();
  const parent = keys.reduce((object, part) => object[part], sheet);
  parent[key] = target.type === 'checkbox' ? (key === 'consumed' && keys[0] === 'emoklore' ? target.checked : target.checked ? '1' : '')
    : target.type === 'number' ? number(target.value) : key === 'edition' ? Number(target.value) : target.value;
  if (keys[0] === 'skills' && key === 'ability' && sheet.system === 'emoklore') parent.abilityAuto = false;
  dirty = true;
  if (key === 'name' && !keys.length) document.querySelector('#sheet-name').textContent = sheet.name || '新規探索者';
  if (key === 'edition') document.querySelector('#sheet-edition').textContent = ruleName(sheet);
  renderSaved();
  updateGameFigures();
});

document.addEventListener('change', event => {
  if (event.target.id !== 'portrait-file' || !sheet) return;
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 2_500_000 || !/^image\/(?:png|jpeg|webp|gif)$/.test(file.type)) {
    notify('2.5 MB以下のPNG・JPEG・WebP・GIFを選んでください。', true);
    return;
  }
  const draft = sheet;
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    if (draft !== sheet) return;
    sheet.portrait = reader.result;
    dirty = true;
    renderMain();
  });
  reader.addEventListener('error', () => notify('画像を読み込めませんでした。', true));
  reader.readAsDataURL(file);
});

document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 's' && sheet && !dialog.open) {
    event.preventDefault();
    main.querySelector('[data-action="save"]')?.click();
  }
});
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
dialog.addEventListener('close', () => { if (!dialog.open) cancelBulkImport(); });
window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });

try {
  sheets = (await request('library')).sheets;
  selectSheet(findSheets()[0]);
} catch (error) {
  loadError = error.message;
  selectSheet(null);
}
try { paletteTemplates = await request('settings/palettes'); }
catch (error) { notify(error.message, true); }
