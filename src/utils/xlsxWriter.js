import { zipSync } from 'fflate';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const encode = (s) => new TextEncoder().encode(s);
const stripXmlControlChars = (str) => {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0xfffe ||
      code === 0xffff
    ) {
      continue;
    }
    out += str[i];
  }
  return out;
};
const sanitizeSheetStem = (str) =>
  Array.from(str, (ch) => {
    const code = ch.charCodeAt(0);
    if (code <= 0x1f || '\\/*?:[]'.includes(ch)) return ' ';
    return ch;
  })
    .join('')
    .trim()
    .replace(/^'+|'+$/g, '');
const xml = (val) => {
  const s = String(val ?? '');
  return stripXmlControlChars(s.toWellFormed ? s.toWellFormed() : s)
    .replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
};

function colName(i) {
  let name = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  return name;
}

function rowsXml(rows) {
  return rows.map(({ values, bold }, ri) => {
    const ref = ri + 1;
    return '<row r="'+ref+'">'+values.map((value, ci) => {
      const dim = colName(ci)+ref;
      const style = bold ? ' s="1"' : '';
      if (typeof value === 'number' && Number.isFinite(value)) return '<c r="'+dim+'"'+style+'><v>'+value+'</v></c>';
      if (typeof value === 'boolean') return '<c r="'+dim+'"'+style+' t="b"><v>'+(value?1:0)+'</v></c>';
      return '<c r="'+dim+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+xml(String(value ?? '').slice(0,32767))+'</t></is></c>';
    }).join('')+'</row>';
  }).join('');
}

const styles = XML+'<styleSheet xmlns="'+MAIN+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  +'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  +'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  +'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  +'<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
  +'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

export function makeXlsx(sheets) {
  const filenames = {};
  const names = new Set();
  const specs = sheets.map((sheet, i) => {
    const fallback = 'Feuille_'+(i+1);
    const stem = sanitizeSheetStem(String(sheet.name || fallback)) || fallback;
    let name = stem.slice(0,31), dup = 1;
    while (names.has(name.toLowerCase())) { const tail=' ('+(++dup)+')';name=stem.slice(0,31-tail.length)+tail; }
    names.add(name.toLowerCase());
    const widths = sheet.headers.map((_, col) => {
      const len = sheet.rows.reduce((n,{values})=>Math.max(n,String(values[col] ?? '').length),0);
      return '<col min="'+(col+1)+'" max="'+(col+1)+'" width="'+Math.min(44,Math.max(11,len+3))+'" customWidth="1"/>';
    }).join('');
    const id=i+1;
    filenames['xl/worksheets/sheet'+id+'.xml']=encode(XML+'<worksheet xmlns="'+MAIN+'">'+(widths?'<cols>'+widths+'</cols>':'')+'<sheetData>'+rowsXml(sheet.rows)+'</sheetData></worksheet>');
    return {name,id};
  });
  filenames['[Content_Types].xml']=encode(XML+'<Types xmlns="'+CT+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    +'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + specs.map(({id})=>'<Override PartName="/xl/worksheets/sheet'+id+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>');
  filenames['_rels/.rels']=encode(XML+'<Relationships xmlns="'+REL+'"><Relationship Id="rId1" Type="'+OFFICE+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  filenames['xl/_rels/workbook.xml.rels']=encode(XML+'<Relationships xmlns="'+REL+'">'+specs.map(({id})=>'<Relationship Id="rId'+id+'" Type="'+OFFICE+'/worksheet" Target="worksheets/sheet'+id+'.xml"/>').join('')
    +'<Relationship Id="rIdStyles" Type="'+OFFICE+'/styles" Target="styles.xml"/></Relationships>');
  filenames['xl/workbook.xml']=encode(XML+'<workbook xmlns="'+MAIN+'" xmlns:r="'+OFFICE+'"><sheets>'+specs.map(({id,name})=>'<sheet name="'+xml(name)+'" sheetId="'+id+'" r:id="rId'+id+'"/>').join('')+'</sheets></workbook>');
  filenames['xl/styles.xml']=encode(styles);
  return zipSync(filenames,{level:4});
}

