// Adapter for nomad101.notes.v1. Only title/body enter the editor.
// IDs are scoped to this edit session, independent of paragraph order.
const titleLimit = 90;
const bodyLimit = 4000;

// A heading starts a future sheet. Unmarked lines belong to the preceding
// heading (or to the introduction). Never interpret embedded HTML.
export function noteSections(body) {
  const sections=[];
  const lines=checkText(body,bodyLimit).split(/\r\n?|\n/);
  let current={title:'',lines:[]};
  for(const line of lines) {
    const mark=/^##[ \t]+(.+)$/.exec(line);
    if(mark?.[1].trim()) {
      if(current.title || current.lines.length) sections.push(current);
      current={title:mark[1].trim(),lines:[]};
    } else current.lines.push(line);
  }
  sections.push(current);
  return sections.map(({title,lines})=>({title,text:lines.join('\n').trim()}));
}

// Geometry belongs to the parent note. Resolve exact matches first, including
// closed sections, so a removed heading cannot steal a sibling's open leaf.
export function relinkLeaves(leaves, before, after) {
  const headings=body=>noteSections(body).filter(s=>s.title);
  const old=headings(before), next=headings(after);
  const used=new Set(), linked=new Map();
  for (const match of [
    (a,b)=>a.title===b.title && a.text===b.text,
    (a,b)=>a.title===b.title,
    (a,b)=>a.text && a.text===b.text,
    (a,b,i,j)=>old.length===next.length && i===j,
  ]) {
    old.forEach((section,i)=>{
      if(linked.has(i)) return;
      const slot=next.findIndex((s,j)=>!used.has(j) && match(section,s,i,j));
      if(slot!==-1) { used.add(slot); linked.set(i,slot); }
    });
  }
  return leaves.filter(l=>linked.has(l.slot)).map(l=>({...l,slot:linked.get(l.slot)}));
}

export function toggleHeading(body, caret) {
  checkText(body,bodyLimit);
  const start=body.slice(0,caret).lastIndexOf('\n')+1;
  const remove=body.startsWith('## ',start);
  if(!remove && body.length+3>bodyLimit) return null;
  const end=body.indexOf('\n',start);
  return {
    body:body.slice(0,start)+(remove ? body.slice(start+3) : '## '+body.slice(start)),
    start:remove?start:start+3, end:(end===-1?body.length:end)+(remove?-3:3)
  };
}

function checkText(value, limit) {
  if (typeof value !== 'string') throw new TypeError('Expected plain text');
  if (value.length > limit) throw new RangeError('Note is too long');
  return value;
}

export function noteToBlocks({title, body}) {
  const heading = {id:'title', type:'heading', text:checkText(title, titleLimit)};
  // Preserve soft line breaks. Blank lines divide paragraphs. Keep the
  // exact separators in their slots, including Windows line endings.
  const parts = checkText(body, bodyLimit).split(/((?:\r\n|\r(?!\n)|\n)(?:[ \t]*(?:\r\n|\r(?!\n)|\n))+)/);
  const blocks = [heading];
  const separators = [];
  for (let i = 0; i < parts.length; ++i) {
    if (i % 2) separators.push(parts[i]);
    else blocks.push({id:'p'+blocks.length, type:'paragraph', text:parts[i]});
  }
  return {blocks, separators};
}

export function blocksToNote({blocks, separators = []}) {
  if (!Array.isArray(blocks) || blocks[0]?.type !== 'heading' || !Array.isArray(separators)) {
    throw new TypeError('Expected a heading followed by paragraphs');
  }
  const title = checkText(blocks[0].text, titleLimit);
  let body = '';
  for (let i = 1; i < blocks.length; ++i) {
    const block = blocks[i];
    if (block?.type !== 'paragraph') throw new TypeError('Unsupported block');
    if (i > 1) {
      const separator = checkText(separators[i-2] ?? '\n\n', bodyLimit);
      if (!/^[\r\n \t]+$/.test(separator) || separator.replaceAll('\r\n','\n').split(/[\r\n]/).length < 3) {
        throw new TypeError('Expected a blank line');
      }
      body += separator;
    }
    body = checkText(body + checkText(block.text, bodyLimit), bodyLimit);
  }
  return {title, body};
}

export function moveParagraph(draft, id, step) {
  const index = draft.blocks.findIndex(block => block.id === id);
  if (index < 1 || ![-1,1].includes(step)) throw new RangeError('Expected a paragraph and one step');
  const next = index + step;
  if (next < 1 || next >= draft.blocks.length) return draft;
  const blocks = draft.blocks.slice();
  [blocks[index], blocks[next]] = [blocks[next], blocks[index]];
  return {...draft, blocks};
}

// The textarea works in UTF-16 offsets. Preserve a selection inside a
// paragraph, and leave multi-paragraph selections and blank lines alone.
export function paragraphAt(body, start, end = start) {
  const draft = noteToBlocks({title:'', body});
  const {blocks, separators} = draft;
  let offset = 0;
  for (let i = 1; i < blocks.length; ++i) {
    const block = blocks[i];
    const last = offset + block.text.length;
    if (start >= offset && end <= last && block.text.trim()) {
      const result = {};
      for (const step of [-1,1]) {
        const adjacent = blocks[i + step];
        if (adjacent?.type !== 'paragraph' || !adjacent.text.trim()) continue;
        const delta = step * (adjacent.text.length + separators[Math.min(i, i+step)-1].length);
        result[step] = () => ({
          body:blocksToNote(moveParagraph(draft, block.id, step)).body,
          start:start+delta, end:end+delta
        });
      }
      return result;
    }
    offset = last + (separators[i-1]?.length ?? 0);
  }
  return {};
}
