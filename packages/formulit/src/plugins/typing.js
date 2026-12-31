import { html } from 'lit';
import { closestBlock } from '../core/inline.js';
import { toCodeBlock, toCodeBlockAtSelection } from './code-block.js';
import { toggleQuote, unwrapListsFromParagraphs } from './basic.js';
import { toggleTodo } from './lists.js';

/**
 * 入力補助：Markdown 風のオートフォーマットと、スラッシュコマンド。
 * オートフォーマットは 1 回の「元に戻す」で入力した記号の状態に戻せる。
 */

const inCode = (node) => !!(node.nodeType === 1 ? node : node.parentElement)?.closest('pre,code');

/* ================= オートフォーマット ================= */

const enterFrom = new WeakMap(); // editor → Enter の直前に抜け出す途中だった装飾の要素名
const escapes = new WeakMap(); // editor → { el, after }：直前に作った装飾要素と、その直後のテキストノード

/** カーソルが「装飾の直後」にあるか（ブラウザによっては装飾の末尾として扱われる） */
function atEscape(ed) {
  const st = escapes.get(ed);
  const r = ed.getRange();
  if (!st || !r?.collapsed || !st.el.isConnected) return null;
  const n = r.startContainer;
  if (n === st.after && r.startOffset === 0) return st;
  const last = st.el.lastChild;
  if (n === st.el && r.startOffset === st.el.childNodes.length) return st;
  if (last?.nodeType === 3 && n === last && r.startOffset === last.length) return st;
  if (n === st.el.parentNode && r.startOffset === [...n.childNodes].indexOf(st.el) + 1) return st;
  return null;
}

/** node・offset から el の末尾までに、文字も画像なども無いか */
function isAtEnd(el, node, offset) {
  const rest = document.createRange();
  rest.selectNodeContents(el);
  rest.setStart(node, offset);
  const frag = rest.cloneContents();
  return !frag.textContent && !frag.querySelector('br,img,[contenteditable=false]');
}

/**
 * インラインコードの末尾で → を押したら、文字を飛ばさずにコードの外へ出る（次の入力はコードの外に入る）。
 * DOM は変えないので、原文の保持には影響しない。
 */
function leaveInlineCode(ed) {
  const r = ed.getRange();
  if (!r?.collapsed || atEscape(ed)) return false;
  const el = ed.closestAtSelection('code');
  if (!el || el.closest('pre') || !isAtEnd(el, r.startContainer, r.startOffset)) return false;
  const next = el.nextSibling;
  const after = next?.nodeType === 3 ? next : document.createTextNode('');
  if (after.isConnected) ed.setCaretAt(after, 0);
  else ed.setCaretAt(el.parentNode, [...el.parentNode.childNodes].indexOf(el) + 1);
  escapes.set(ed, { el, after });
  return true;
}

/** 見出しの先頭で Enter：見出しを増やさず、上に書式のない空の段落を作る（カーソルは見出しに残る） */
function insertParagraphBeforeHeading(ed) {
  const r = ed.getRange();
  const block = r?.collapsed && closestBlock(r.startContainer, ed.editable);
  if (!block || !block.matches('h1,h2,h3,h4,h5,h6') || !block.textContent.trim()) return false;
  const before = document.createRange();
  before.selectNodeContents(block);
  before.setEnd(r.startContainer, r.startOffset);
  const frag = before.cloneContents();
  if (frag.textContent || frag.querySelector('br,img,[contenteditable=false]')) return false;
  ed.transact(() => {
    const p = document.createElement('p');
    p.append(document.createElement('br'));
    block.before(p);
  });
  return true;
}

/** カーソルの直後が段落内の改行（<br>）なら、改行より後ろの行を次の段落に分ける */
function splitFollowingLines(block, node, offset) {
  const rest = document.createRange();
  rest.selectNodeContents(block);
  rest.setStart(node, offset);
  const frag = rest.cloneContents();
  const first = [...frag.childNodes].find((n) => n.nodeType !== 3 || n.data);
  if (first?.nodeName !== 'BR') return;
  rest.deleteContents();
  first.remove();
  const lead = [...frag.childNodes].find((n) => n.nodeType !== 3 || n.data);
  if (lead?.nodeType === 3) lead.data = lead.data.replace(/^\n/, '');
  if (!frag.textContent.trim() && !frag.querySelector('br,img,[contenteditable=false]')) return;
  const next = block.cloneNode(false);
  next.removeAttribute('id');
  next.append(frag);
  block.after(next);
}

/** カーソルのある行の先頭（段落内の改行 <br> の直後か、段落の先頭）からカーソルまでの範囲と、その <br> */
function lineBeforeCaret(block, node, offset) {
  const line = document.createRange();
  line.setStart(block, 0);
  line.setEnd(node, offset);
  const br = [...block.querySelectorAll('br')].findLast((el) => line.intersectsNode(el)) ?? null;
  if (br) line.setStartAfter(br);
  return { line, br };
}

/** 段落内の改行 br より前の行を、前の段落に分ける（元の段落の属性は前の段落に残す） */
function splitPrecedingLines(block, br) {
  const range = document.createRange();
  range.setStart(block, 0);
  range.setEndBefore(br);
  const prev = block.cloneNode(false);
  prev.append(range.extractContents());
  br.remove();
  if (!prev.textContent && !prev.querySelector('br,img,[contenteditable=false]')) prev.append(document.createElement('br'));
  block.removeAttribute('id');
  block.before(prev);
}

/**
 * カーソルのある ``` の行をコードブロックにする（transact の中から呼ぶ）。
 * 段落内の改行で区切られた前の行・後ろの行は、それぞれ別の段落に残す。
 */
function fenceLineToCodeBlock(ed, block, node, offset, lang) {
  const { line, br } = lineBeforeCaret(block, node, offset);
  splitFollowingLines(block, node, offset);
  if (br) splitPrecedingLines(block, br);
  line.setStart(block, 0);
  line.deleteContents();
  if (!block.textContent.trim()) block.replaceChildren(document.createElement('br'));
  ed.setCaretAt(block, 0);
  toCodeBlockAtSelection(ed, lang || 'plaintext');
}

/**
 * カーソルのあるブロックの要素名を変える（execCommand('formatBlock') は空の段落で余計な <p> を残すことがあるため自前で）。
 * 属性と中身はそのまま移す。
 */
export function renameBlockAtSelection(ed, tag) {
  const r = ed.getRange();
  if (!r) return;
  const block = closestBlock(r.startContainer, ed.editable);
  if (!block || !block.matches('p,h1,h2,h3,h4,h5,h6,div,pre') || block.localName === tag) return;
  const saved = [r.startContainer, r.startOffset];
  const n = document.createElement(tag);
  for (const a of block.attributes) n.setAttribute(a.name, a.value);
  n.append(...block.childNodes);
  block.replaceWith(n);
  try { ed.setCaretAt(saved[0] === block ? n : saved[0], saved[1]); } catch { ed.setCaretAt(n, 0); }
}

const BLOCK_RULES = [
  { re: /^(#{1,6}) $/, run: (ed, m) => renameBlockAtSelection(ed, `h${m[1].length}`) },
  { re: /^[-*+] $/, run: (ed) => { document.execCommand('insertUnorderedList'); unwrapListsFromParagraphs(ed); } },
  {
    re: /^(\d+)[.)] $/,
    run: (ed, m) => {
      document.execCommand('insertOrderedList');
      unwrapListsFromParagraphs(ed);
      const n = parseInt(m[1], 10);
      const ol = ed.closestAtSelection('ol');
      if (ol && n !== 1) ol.setAttribute('start', String(n));
    },
  },
  { re: /^> $/, run: 'quote' },
  { re: /^\[( |x|X)?\] $/, run: 'todo' },
];
const FENCE_WITH_SPACE = /^```([\w+#-]*) $/;

// d フラグ：中身の位置（m.indices）を使い、元の文字列から取り出すため（foldIme で記号だけ置き換えて照合する）
const INLINE_RULES = [
  { re: /(\*\*|__)(?=\S)([^*_]+?)(?<=\S)\1$/du, tag: 'b', group: 2 },
  { re: /~~(?=\S)([^~]+?)(?<=\S)~~$/du, tag: 's', group: 1 },
  { re: /`([^`]+)`$/du, tag: 'code', group: 1 },
  { re: /(?<![*_\p{L}\p{N}])([*_])(?=\S)([^*_]+?)(?<=\S)\1$/du, tag: 'i', group: 2 },
];

/**
 * 日本語入力でよく入る全角の ｀ と全角空白を、入力変換の記号としては半角と同じに扱う（文字数は変わらない）。
 * 全角の ＊ ＿ ～ は普通の文でも使うので対象にしない。
 */
const foldIme = (s) => s.replace(/｀/g, '`').replace(/\u3000/g, ' ');

function autoformatBlock(ed, node, offset) {
  const block = closestBlock(node, ed.editable);
  if (!block || !block.matches('p, div') || block.closest('li,td,th,blockquote,pre')) return false;
  // ``` は、段落内の改行の後ろの行でも変換する（ほかの記号は段落の先頭の行だけ）
  const { line } = lineBeforeCaret(block, node, offset);
  const fence = foldIme(line.toString()).replace(/\u00a0/g, ' ').replace(/^\n/, '').match(FENCE_WITH_SPACE);
  if (fence) {
    ed.transact(() => fenceLineToCodeBlock(ed, block, node, offset, fence[1]));
    return true;
  }
  const pre = document.createRange();
  pre.setStart(block, 0);
  pre.setEnd(node, offset);
  const before = foldIme(pre.toString()).replace(/ /g, ' ');
  for (const rule of BLOCK_RULES) {
    const m = before.match(rule.re);
    if (!m) continue;
    ed.transact(() => {
      pre.deleteContents();
      if (!block.textContent && !block.querySelector('br')) block.append(document.createElement('br'));
      ed.setCaretAt(block, 0);
      if (typeof rule.run === 'function') rule.run(ed, m);
    });
    if (rule.run === 'quote') toggleQuote(ed);
    if (rule.run === 'todo') toggleTodo(ed, { checked: /x/i.test(m[1] ?? '') });
    return true;
  }
  return false;
}

function autoformatHr(ed, node) {
  const block = closestBlock(node, ed.editable);
  if (!block?.matches('p') || block.closest('li,td,th,blockquote') || block.textContent.replace(/ /g, ' ').trim() !== '---') return false;
  ed.transact(() => {
    const hr = document.createElement('hr');
    const p = document.createElement('p');
    p.append(document.createElement('br'));
    block.replaceWith(hr, p);
    ed.setCaretAt(p, 0);
  });
  return true;
}

function autoformatInline(ed, node, offset) {
  const text = node.data.slice(0, offset);
  const folded = foldIme(text);
  for (const rule of INLINE_RULES) {
    const m = folded.match(rule.re);
    if (!m) continue;
    const start = offset - m[0].length;
    ed.transact(() => {
      const r = document.createRange();
      r.setStart(node, start);
      r.setEnd(node, offset);
      r.deleteContents();
      const el = document.createElement(rule.tag);
      el.textContent = text.slice(...m.indices[rule.group]);
      r.insertNode(el);
      // 続けて入力した文字が装飾の外に入るよう、直後にテキストノードを置いてそこへカーソルを移す
      // （ブラウザはカーソルを装飾の中に入れがちなので、次の 1 文字は自前で入れる: onBeforeInput）
      const after = document.createTextNode('');
      el.after(after);
      ed.setCaretAt(after, 0);
      escapes.set(ed, { el, after });
    });
    return true;
  }
  return false;
}

/**
 * 行（段落内の改行で区切られた行も）が ``` / ```言語名 だけのときの Enter：改行せずコードブロックにする（GitHub・Typora と同じ）。
 * カーソルが行末にある場合だけ。変換したら true。
 */
function autoformatFenceOnEnter(ed) {
  if (ed.autoformat === false) return false;
  const r = ed.getRange();
  if (!r?.collapsed) return false;
  const block = closestBlock(r.startContainer, ed.editable);
  if (!block?.matches('p, div') || block.closest('li,td,th,blockquote,pre')) return false;
  const { line } = lineBeforeCaret(block, r.startContainer, r.startOffset);
  const after = document.createRange();
  after.setStart(r.startContainer, r.startOffset);
  after.setEnd(block, block.childNodes.length);
  // 後ろに文字があれば普通の改行。ただし段落内の改行（<br>）の後ろは別の行なので、次の段落に分ける
  const following = after.cloneContents();
  const next = [...following.childNodes].find((n) => n.nodeType !== 3 || n.data);
  if (next?.nodeName !== 'BR' && following.textContent.replace(/[\s\u00a0]/g, '')) return false;
  const m = foldIme(line.toString()).replace(/\u00a0/g, ' ').trim().match(/^```([\w+#-]*)$/);
  if (!m) return false;
  // ``` を消してコードブロックにするまでを 1 つの履歴にする（1 回の「元に戻す」で ``` の行に戻る）
  const { startContainer, startOffset } = r;
  ed.transact(() => fenceLineToCodeBlock(ed, block, startContainer, startOffset, m[1]));
  return true;
}

/** 文字を入れた直後（data は入れた文字列）の入力変換。キー入力でも、日本語入力の確定でも呼ぶ */
function autoformatAfter(ed, data) {
  if (ed.autoformat === false) return;
  const r = ed.getRange();
  if (!r?.collapsed || r.startContainer.nodeType !== 3 || inCode(r.startContainer)) return;
  const node = r.startContainer;
  const offset = r.startOffset;
  const last = foldIme(data.at(-1) ?? '');
  if (!last) return;
  if (last === ' ' || last === '\u00a0') { if (autoformatBlock(ed, node, offset)) return; }
  if (last === '-') { if (autoformatHr(ed, node)) return; }
  if ('*_`~'.includes(last)) autoformatInline(ed, node, offset);
}

/* ================= スラッシュコマンド ================= */

const heading = (n) => (ed) => ed.transact(() => renameBlockAtSelection(ed, `h${n}`));
const item = (name) => (ed) => ed.items[name]?.action(ed);

export const SLASH_COMMANDS = [
  { label: '見出し 1', keywords: 'h1 heading midashi みだし 見出し', run: heading(1) },
  { label: '見出し 2', keywords: 'h2 heading midashi みだし 見出し', run: heading(2) },
  { label: '見出し 3', keywords: 'h3 heading midashi みだし 見出し', run: heading(3) },
  { label: '本文', keywords: 'p paragraph text honbun ほんぶん 段落', run: (ed) => ed.transact(() => renameBlockAtSelection(ed, 'p')) },
  { label: '箇条書き', keywords: 'ul bullet list kajougaki かじょうがき リスト', item: 'ul' },
  { label: '番号付きリスト', keywords: 'ol number list bangou ばんごう リスト', item: 'ol' },
  { label: 'ToDo リスト', keywords: 'todo task check チェック タスク', item: 'todoList' },
  { label: '引用', keywords: 'quote blockquote inyou いんよう', item: 'quote' },
  { label: 'コードブロック', keywords: 'code pre codeblock コード', run: (ed) => toCodeBlock(ed, 'plaintext'), needs: 'codeBlock' },
  { label: '表', keywords: 'table hyou ひょう テーブル', item: 'table' },
  { label: '画像', keywords: 'image img picture gazou がぞう 写真', item: 'image' },
  { label: 'メディア埋め込み', keywords: 'media youtube video 動画 どうが 埋め込み', item: 'mediaEmbed' },
  { label: '水平線', keywords: 'hr line rule suiheisen すいへいせん 区切り', item: 'hr' },
  { label: '改ページ', keywords: 'pagebreak page break kaipeji かいぺーじ 印刷', item: 'pageBreak' },
  { label: '目次', keywords: 'toc contents mokuji もくじ', item: 'toc' },
  { label: 'HTML 埋め込み', keywords: 'html embed raw', item: 'htmlEmbed' },
  { label: '特殊文字・絵文字', keywords: 'special char emoji 記号 きごう 絵文字 えもじ', run: (ed) => ed.openDropdownItem('specialChars'), needs: 'specialChars' },
];

const slashes = new WeakMap(); // editor → { node, offset, query, index, list }

function availableCommands(ed) {
  const items = ed.items;
  return (ed.slashCommands ?? SLASH_COMMANDS).filter((c) => (c.item ? items[c.item] : (!c.needs || items[c.needs])));
}

function filterCommands(ed, q) {
  const all = availableCommands(ed);
  if (!q) return all;
  const k = q.toLowerCase();
  return all.filter((c) => c.label.toLowerCase().includes(k) || c.keywords.toLowerCase().includes(k));
}

function closeSlash(ed) {
  if (!slashes.has(ed)) return;
  slashes.delete(ed);
  ed.hidePopup();
}

function renderSlash(ed) {
  const st = slashes.get(ed);
  if (!st) return html``;
  if (!st.list.length) return html`<div class="empty">一致するコマンドがありません</div>`;
  return st.list.map((c, i) => html`<div class="opt" role="option" aria-selected=${String(i === st.index)} data-command=${c.label}
    @mouseenter=${() => { st.index = i; ed.requestUpdate(); }}
    @click=${() => runSlash(ed, i)}>${c.label}</div>`);
}

function slashRect(ed) {
  const st = slashes.get(ed);
  if (!st?.node.isConnected) return null;
  const r = document.createRange();
  r.setStart(st.node, st.offset);
  r.setEnd(st.node, Math.min(st.offset + 1, st.node.length));
  return r.getBoundingClientRect();
}

function openSlash(ed, node, offset) {
  slashes.set(ed, { node, offset, query: '', index: 0, list: filterCommands(ed, '') });
  ed.showPopup({ render: renderSlash, rect: () => slashRect(ed) });
}

/** 入力に合わせて絞り込み。"/" の位置が崩れたら閉じる */
function updateSlash(ed) {
  const st = slashes.get(ed);
  if (!st) return;
  const r = ed.getRange();
  if (!r?.collapsed || r.startContainer !== st.node || r.startOffset <= st.offset || !/^[/／]/.test(st.node.data.slice(st.offset))) {
    closeSlash(ed);
    return;
  }
  const q = st.node.data.slice(st.offset + 1, r.startOffset);
  if (/\s/.test(q) || q.length > 24) { closeSlash(ed); return; }
  st.query = q;
  st.list = filterCommands(ed, q);
  st.index = Math.min(st.index, Math.max(0, st.list.length - 1));
  ed.requestUpdate();
}

function runSlash(ed, i) {
  const st = slashes.get(ed);
  const cmd = st?.list[i ?? st.index];
  if (!cmd) return;
  const r = document.createRange();
  r.setStart(st.node, st.offset);
  r.setEnd(st.node, Math.min(st.node.length, st.offset + 1 + st.query.length));
  closeSlash(ed);
  ed.transact(() => {
    const block = closestBlock(st.node, ed.editable);
    r.deleteContents();
    if (block && !block.textContent && !block.querySelector('br,img')) block.append(document.createElement('br'));
    ed.setCaretAt(r.startContainer, r.startOffset);
  });
  if (cmd.item) ed.items[cmd.item]?.action(ed);
  else cmd.run(ed);
  ed.requestUpdate();
}

const slashKey = (fn) => (ed, e) => (slashes.has(ed) ? (fn(ed, e), true) : false);

/* ================= プラグイン ================= */

export const typingPlugin = {
  name: 'typing',
  items: {},
  keymap: {
    ArrowDown: slashKey((ed) => { const st = slashes.get(ed); if (st.list.length) st.index = (st.index + 1) % st.list.length; ed.requestUpdate(); }),
    ArrowUp: slashKey((ed) => { const st = slashes.get(ed); if (st.list.length) st.index = (st.index - 1 + st.list.length) % st.list.length; ed.requestUpdate(); }),
    Enter: (ed) => {
      if (slashes.get(ed)?.list.length) { runSlash(ed); return true; }
      return autoformatFenceOnEnter(ed) || insertParagraphBeforeHeading(ed);
    },
    ArrowRight: leaveInlineCode,
    Tab: (ed) => (slashes.get(ed)?.list.length ? (runSlash(ed), true) : false),
    Escape: slashKey((ed) => closeSlash(ed)),
  },
  init(ed) {
    const onBeforeInput = (e) => {
      // 装飾を作った直後に Enter：ブラウザは装飾を次の行へ持ち越すので、あとで外す（onParagraph）
      if (e.inputType === 'insertParagraph') {
        const st = atEscape(ed);
        if (st) enterFrom.set(ed, st.el.localName);
      }
      // 日本語入力の変換中は、装飾の外にいることを覚えておく（確定時に外へ出す: onCompositionEnd）
      if (/composition/i.test(e.inputType)) return;
      if (e.inputType !== 'insertText' || !e.data || e.isComposing) { if (e.inputType !== 'insertText') escapes.delete(ed); return; }
      const st = atEscape(ed);
      escapes.delete(ed);
      if (!st) return;
      e.preventDefault();
      if (!st.after.isConnected) st.el.after(st.after);
      // 行末の半角スペースは表示上つぶれるので、ブラウザと同じく &nbsp; にする
      const data = e.data === ' ' && !st.after.data ? '\u00a0' : e.data;
      st.after.insertData(0, data);
      ed.setCaretAt(st.after, data.length);
      ed.editable.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: e.data, bubbles: true }));
    };
    // カーソルが装飾の直後から離れていたら、外へ出す対象にしない
    const onCompositionStart = () => { if (!atEscape(ed)) escapes.delete(ed); };
    const onCompositionEnd = (e) => {
      // 日本語入力で確定した文字が装飾の中に入った場合は外へ出す
      const st = escapes.get(ed);
      escapes.delete(ed);
      if (!st || !e.data) return;
      setTimeout(() => {
        const last = st.el.lastChild;
        if (last?.nodeType !== 3 || !last.data.endsWith(e.data)) return;
        // すでに外に入っている場合（装飾の末尾がたまたま同じ文字のとき）は動かさない
        if (!st.el.contains(ed.getRange()?.startContainer ?? null)) return;
        ed.transact(() => {
          last.deleteData(last.length - e.data.length, e.data.length);
          if (!st.after.isConnected) st.el.after(st.after);
          st.after.insertData(0, e.data);
          ed.setCaretAt(st.after, e.data.length);
        });
      });
    };
    const onParagraph = (e) => {
      const tag = enterFrom.get(ed);
      enterFrom.delete(ed);
      if (!tag || e.inputType !== 'insertParagraph') return;
      const r = ed.getRange();
      if (!r?.collapsed) return;
      const block = closestBlock(r.startContainer, ed.editable);
      for (let n = r.startContainer; n && n !== block && n !== ed.editable; n = n.parentNode) {
        if (n.nodeType !== 1 || n.localName !== tag || n.textContent.replace(/\u200b/g, '')) continue;
        ed.transact(() => {
          const parent = n.parentNode;
          const at = [...parent.childNodes].indexOf(n);
          const kids = [...n.childNodes];
          n.replaceWith(...kids);
          if (!parent.firstChild) parent.append(document.createElement('br'));
          ed.setCaretAt(parent, Math.min(at, parent.childNodes.length));
        });
        break;
      }
    };
    ed.editable.addEventListener('input', onParagraph);
    ed.editable.addEventListener('beforeinput', onBeforeInput);
    ed.editable.addEventListener('compositionstart', onCompositionStart);
    ed.editable.addEventListener('compositionend', onCompositionEnd);
    // 日本語入力で確定した文字は、キー入力の input では変換されないので確定時に変換する
    // （装飾の外へ出す処理 onCompositionEnd の後に動くよう、setTimeout の順で並べる）
    const onCompositionAutoformat = (e) => {
      if (!e.data) return;
      setTimeout(() => { if (!slashes.has(ed)) autoformatAfter(ed, e.data); });
    };
    ed.editable.addEventListener('compositionend', onCompositionAutoformat);
    const onInput = (e) => {
      if (e.isComposing) return;
      const r = ed.getRange();
      if (!r?.collapsed || r.startContainer.nodeType !== 3) { closeSlash(ed); return; }
      const node = r.startContainer;
      const offset = r.startOffset;
      if (slashes.has(ed)) { updateSlash(ed); if (slashes.has(ed)) return; }
      if (inCode(node) || !['insertText', 'insertCompositionText', 'insertReplacementText'].includes(e.inputType)) return;
      const data = e.data ?? '';
      const last = data.at(-1);
      // スラッシュコマンド：行頭または空白の直後に "/"
      if ((last === '/' || last === '／') && ed.slashCommands !== false) {
        const prev = node.data[offset - 2];
        const blockStart = (() => {
          const b = closestBlock(node, ed.editable);
          if (!b) return offset === 1;
          const rr = document.createRange();
          rr.setStart(b, 0);
          rr.setEnd(node, offset - 1);
          return rr.toString().replace(/[\s ]/g, '') === '';
        })();
        if (blockStart || prev === ' ' || prev === ' ') { openSlash(ed, node, offset - 1); return; }
      }
      autoformatAfter(ed, data);
    };
    const onSel = () => { if (slashes.has(ed)) updateSlash(ed); };
    const onBlur = () => setTimeout(() => { if (!ed.matches(':focus-within')) closeSlash(ed); }, 0);
    ed.editable.addEventListener('input', onInput);
    ed.addEventListener('formulit-selectionchange', onSel);
    ed.editable.addEventListener('blur', onBlur);
    return () => {
      ed.editable.removeEventListener('beforeinput', onBeforeInput);
      ed.editable.removeEventListener('input', onParagraph);
      ed.editable.removeEventListener('compositionstart', onCompositionStart);
      ed.editable.removeEventListener('compositionend', onCompositionEnd);
      ed.editable.removeEventListener('compositionend', onCompositionAutoformat);
      ed.editable.removeEventListener('input', onInput);
      ed.removeEventListener('formulit-selectionchange', onSel);
      ed.editable.removeEventListener('blur', onBlur);
    };
  },
};
