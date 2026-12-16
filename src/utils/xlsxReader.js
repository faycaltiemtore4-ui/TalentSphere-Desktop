import { unzipSync } from 'fflate';

const MAX_XML = 12 * 1024 * 1024;
const BAD_XML = /<!\s*(?:DOCTYPE|ENTITY)/i;
const find = (root, name) => Array.from(root.getElementsByTagNameNS('*', name));
const value = (root,name) => find(root,name)[0]?.textContent ?? '';
const repeated = (root) => find(root,'t').map(n=>n.textContent).join('');

function xmlFile(bytes) {
  if(!bytes)throw new Error('Classeur incomplet.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(BAD_XML.test(text))throw new Error('Structure XML non autorisée.');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(find(doc,'parsererror').length)throw new Error('Feuille Excel illisible.');
  return doc;
}

function col(ref) {
  const match=/^([A-Z]{1,3})[1-9][0-9]*$/.exec(ref || '');
  if(!match)return -1;
  return [...match[1]].reduce((i,c)=>i*26+c.charCodeAt(0)-64,0)-1;
}

export function readFirstWorksheet(bytes) {
  const parts=new Set();
  let overall=0;
  const accept=/^(?:xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/worksheets\/[A-Za-z0-9_.-]+\.xml)$/;
  const files=unzipSync(bytes,{filter(file){
    if(/(?:^|\/)vbaProject\.bin$/i.test(file.name))throw new Error('Les classeurs avec macros ne sont pas autorisés.');
    if(!accept.test(file.name))return false;
    if(parts.has(file.name)||parts.size>=50||!Number.isSafeInteger(file.originalSize)||file.originalSize<0)throw new Error('Structure du classeur non autorisée.');
    parts.add(file.name); overall+=file.originalSize;
    if(overall>MAX_XML)throw new Error('Contenu Excel décompressé trop volumineux.');
    return true;
  }});
  const workbook=xmlFile(files['xl/workbook.xml']);
  const first=find(workbook,'sheet')[0];
  if(!first)throw new Error('Le fichier ne contient aucune feuille exploitable.');
  const id=first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||first.getAttribute('r:id');
  const rel=find(xmlFile(files['xl/_rels/workbook.xml.rels']),'Relationship').find(n=>n.getAttribute('Id')===id);
  if(!rel||rel.getAttribute('TargetMode')==='External'||!rel.getAttribute('Type')?.endsWith('/worksheet'))throw new Error('La première feuille n’est pas exploitable.');
  const target=rel.getAttribute('Target')||'';
  const src=target.startsWith('/')?target.slice(1):'xl/'+target;
  if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(src))throw new Error('Chemin de feuille non valide.');
  const shared=files['xl/sharedStrings.xml']?find(xmlFile(files['xl/sharedStrings.xml']),'si').map(repeated):[];
  const matrix=[];
  for (const row of find(xmlFile(files[src]),'row')) {
    if(matrix.length>=505)throw new Error('Le fichier dépasse la limite de 500 employés.');
    const out=[];
    for(const c of find(row,'c')){
      const idx=col(c.getAttribute('r'));
      if(idx<0||idx>=128)continue;
      const kind=c.getAttribute('t')||'n', raw=value(c,'v');
      out[idx]=kind==='inlineStr'?repeated(c):
        kind==='s'?shared[Number(raw)]??'':
        kind==='b'?raw==='1':
        kind==='n'&&raw!==''&&Number.isFinite(Number(raw))?Number(raw):
        kind==='e'?'':raw;
    }
    if(out.some(v=>String(v??'').trim()))matrix.push(out);
  }
  const d1904=find(workbook,'workbookPr')[0]?.getAttribute('date1904');
  return { name:first.getAttribute('name')||'Feuille1', matrix, epochOffset:d1904==='1'||d1904==='true'?1462:0 };
}
