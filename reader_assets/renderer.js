(function () {
  'use strict';

  const GREEK = {
    alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', varepsilon:'ϵ', zeta:'ζ', eta:'η', theta:'θ', vartheta:'ϑ', iota:'ι', kappa:'κ', lambda:'λ', mu:'μ', nu:'ν', xi:'ξ', pi:'π', varpi:'ϖ', rho:'ρ', sigma:'σ', varsigma:'ς', tau:'τ', upsilon:'υ', phi:'φ', varphi:'ϕ', chi:'χ', psi:'ψ', omega:'ω', Gamma:'Γ', Delta:'Δ', Theta:'Θ', Lambda:'Λ', Xi:'Ξ', Pi:'Π', Sigma:'Σ', Phi:'Φ', Psi:'Ψ', Omega:'Ω'
  };
  const SYMBOLS = {
    times:'×', cdot:'·', div:'÷', pm:'±', mp:'∓', neq:'≠', ne:'≠', le:'≤', leq:'≤', ge:'≥', geq:'≥', approx:'≈', sim:'∼', simeq:'≃', equiv:'≡', infty:'∞', infinity:'∞', partial:'∂', nabla:'∇', ell:'ℓ', hbar:'ℏ', degree:'°', circ:'∘', bullet:'•', ast:'∗', star:'⋆',rightarrow:'→', leftarrow:'←', Rightarrow:'⇒', Leftarrow:'⇐', leftrightarrow:'↔', mapsto:'↦', to:'→', textbackslash:'\\', langle:'⟨', rangle:'⟩', lbrace:'{', rbrace:'}', vert:'|', Vert:'‖', quad:'\u00a0\u00a0\u00a0\u00a0', qquad:'\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0', ldots:'…', cdots:'⋯', dots:'…', sum:'∑', prod:'∏', int:'∫', iint:'∬', lim:'lim', sin:'sin', cos:'cos', tan:'tan', log:'log', ln:'ln', exp:'exp', min:'min', max:'max', det:'det', dim:'dim', sup:'sup', inf:'inf', forall:'∀', exists:'∃', neg:'¬', in:'∈', notin:'∉', subset:'⊂', subseteq:'⊆', supset:'⊃', supseteq:'⊇', cup:'∪', cap:'∩', emptyset:'∅', setminus:'∖', rightleftharpoons:'⇌', longrightarrow:'⟶', longleftarrow:'⟵', longleftrightarrow:'⟷', cases:'cases'
  };
  function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

  // Lightweight TeX-to-MathML converter for common technical formulas (offline).
  // Covers nested groups, fractions, roots, matrices, scripts, Greek letters and operators.
  function texToMathML(tex, display) {
    tex = String(tex || '').replace(/\\(?:left|right|displaystyle|textstyle|scriptstyle|scriptsize|small|large)\b/g, '').trim();
    const matrixMap = {};
    tex = tex.replace(/\\begin\s*\{(matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix)\}([\s\S]*?)\\end\s*\{\1\}/g, (whole, env, body) => {
      const rows = body.split(/\\\\/).map(row => row.split('&').map(cell => cell.trim()));
      const table = `<mtable columnalign="center">${rows.map(row => `<mtr>${row.map(cell => { const m=texToMathML(cell,false).match(/<mrow>([\s\S]*?)<\/mrow>/); return `<mtd><mrow>${m?m[1]:escapeHtml(cell)}</mrow></mtd>`; }).join('')}</mtr>`).join('')}</mtable>`;
      const left=env==='pmatrix'?'(':env==='bmatrix'?'[':env==='Bmatrix'?'{':env==='vmatrix'?'|':env==='Vmatrix'?'‖':'';
      const right=env==='pmatrix'?')':env==='bmatrix'?']':env==='Bmatrix'?'}':env==='vmatrix'?'|':env==='Vmatrix'?'‖':'';
      const rendered=left?`<mrow><mo stretchy="true">${left}</mo>${table}<mo stretchy="true">${right}</mo></mrow>`:table;
      const key=`MATRIXTOKEN${Object.keys(matrixMap).length}END`; matrixMap[key]=rendered; return ` ${key} `;
    });
    const tokens = tex.match(/\\[a-zA-Z]+|\\\\|\\.|[{}]|\s+|[_^]|[0-9]+(?:\.[0-9]+)?|[a-zA-Z]+|[^\s]/g) || [];
    let p = 0;
    const mi = x => `<mi>${escapeHtml(x)}</mi>`;
    const mn = x => `<mn>${escapeHtml(x)}</mn>`;
    const mo = x => `<mo>${escapeHtml(x)}</mo>`;
    function group() {
      if (tokens[p] === '{') { p++; const v = expression('}'); if (tokens[p] === '}') p++; return v; }
      return atom();
    }
    function atom() {
      let t = tokens[p++];
      if (!t) return '';
      if (/^\s+$/.test(t)) return '<mspace width="0.25em"/>';
      if (t === '{') { p--; return group(); }
      if (t === '\\frac') return `<mfrac>${group()}${group()}</mfrac>`;
      if (t === '\\sqrt') { let idx=''; if(tokens[p]==='['){p++;idx=expression(']');if(tokens[p]===']')p++;} const rad=group(); return idx?`<mroot>${rad}<mrow>${idx}</mrow></mroot>`:`<msqrt>${rad}</msqrt>`; }
      if (t === '\\begin') {
        let env=tokens[p++] || ''; if(env==='{')env=tokens[p++]||''; if(tokens[p]==='}')p++;
        const matrixEnv=/^(?:matrix|[pbvB]matrix|smallmatrix)$/.test(env);
        if(matrixEnv){
          const rows=[]; let row=[];
          while(p<tokens.length){ if(tokens[p]==='\\end'){p++;if(tokens[p]==='{')p++;if(tokens[p]===env)p++;if(tokens[p]==='}')p++;break;}
            if(tokens[p]==='\\\\'){p++;rows.push(row);row=[];continue;} if(tokens[p]==='&'){p++;row.push(expression('&'));continue;} row.push(expression('&')); }
          rows.push(row);
          const mtr=rows.map(r=>`<mtr>${r.map(c=>`<mtd><mrow>${c}</mrow></mtd>`).join('')}</mtr>`).join('').replace(/<\/mtd>/g,'</mtd>');
          const body=`<mtable columnalign="center">${mtr}</mtable>`;
          const fence=env==='pmatrix'?'(' : env==='bmatrix'?'[' : env==='Bmatrix'?'{' : env==='vmatrix'?'|' : env==='Vmatrix'?'‖':'';
          const end=env==='pmatrix'?')':env==='bmatrix'?']':env==='Bmatrix'?'}':env==='vmatrix'?'|':env==='Vmatrix'?'‖':'';
          return fence?`<mrow><mo stretchy="true">${fence}</mo>${body}<mo stretchy="true">${end}</mo></mrow>`:body;
        }
        return `<mrow>${expression('\\end')}</mrow>`;
      }
      if (t === '\\text' || t === '\\mathrm' || t === '\\mathbf' || t === '\\mathit' || t === '\\operator') { const v=group(); return t==='\\text'?`<mtext>${stripMathML(v)}</mtext>`:`<mrow mathvariant="${t==='\\mathbf'?'bold':t==='\\mathrm'?'normal':'italic'}">${v}</mrow>`; }
      if (t === '\\overline' || t === '\\bar') return `<mover>${group()}<mo>¯</mo></mover>`;
      if (t === '\\hat') return `<mover>${group()}<mo>ˆ</mo></mover>`;
      if (t === '\\tilde') return `<mover>${group()}<mo>˜</mo></mover>`;
      if (t === '\\vec') return `<mover>${group()}<mo>→</mo></mover>`;
      if (t === '\\sum' || t === '\\prod' || t === '\\int' || t === '\\iint') return mo(SYMBOLS[t.slice(1)] || t.slice(1));
      if (matrixMap[t]) return matrixMap[t];
      if (t === 'MATRIXTOKEN') { const n=tokens[p++], tail=tokens[p++], key=`MATRIXTOKEN${n}${tail==='END'?'END':tail}`; return matrixMap[key] || mi('matrix'); }
      if (t.startsWith('\\')) { const name=t.slice(1); return mi(GREEK[name] || SYMBOLS[name] || name); }
      if (t === '_' || t === '^') { p--; return ''; }
      if (/^[0-9]/.test(t)) return mn(t);
      if (/^[a-zA-Z]+$/.test(t)) return `<mi>${escapeHtml(t)}</mi>`;
      if (/^[({\[]$/.test(t)) return mo(t);
      if (/^[)}\]]$/.test(t)) return mo(t);
      if (/^[=+\-*/<>|,:;]$/.test(t)) return mo(t);
      return mo(t);
    }
    function expression(stop) {
      let out='';
      while(p<tokens.length){ const t=tokens[p]; if(stop && t===stop)break; if(t==='\\end' && stop==='\\end')break; if(t==='&'&&stop==='&')break; if(t==='\\\\'&&stop==='\\\\')break;
        let a=atom(); if(a){while(tokens[p]==='_'||tokens[p]==='^'){const script=tokens[p++],value=group();a=script==='_'?`<msub>${a}<mrow>${value}</mrow></msub>`:`<msup>${a}<mrow>${value}</mrow></msup>`;}out+=a;}
      }
      return out;
    }
    const body=expression();
    return `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${display?'block':'inline'}"><mrow>${body}</mrow></math>`;
  }
  function stripMathML(s){return s.replace(/<[^>]+>/g,'');}
  function renderMath(tex, display){ try{return texToMathML(tex,display);}catch(e){return `<span class="math-fallback" dir="ltr">${escapeHtml(tex)}</span>`;} }

  function inline(src) {
    let text=String(src), placeholders=[];
    const keep = (html) => { const key=`@@MATH${placeholders.length}@@`; placeholders.push(html); return key; };
    // Preserve inline/display TeX delimiters before escaping Markdown syntax.
    text=text.replace(/\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g, (_, a, b) => keep(renderMath(a||b,true)));
    text=text.replace(/\\\((.+?)\\\)|\$([^$\n]+)\$/g, (_, a, b) => keep(renderMath(a||b,false)));
    text=text.replace(/`([^`]+)`/g, (_, code) => keep(`<code class="inline-code" dir="ltr">${escapeHtml(code)}</code>`));
    let out=escapeHtml(text);
    out=out.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>');
    out=out.replace(/\*([^*]+)\*/g,'<em>$1</em>').replace(/_([^_]+)_/g,'<em>$1</em>');
    out=out.replace(/~~([^~]+)~~/g,'<del>$1</del>');
    out=out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
    // Isolate Latin/technical runs in Persian prose to prevent BiDi punctuation drift.
    out=out.replace(/@@MATH(\d+)@@|([A-Za-z][A-Za-z0-9_]*(?:[ .:+\-/][A-Za-z0-9_]+)*)(?![^<]*>)/g, (_, idx, run) => idx !== undefined ? `@@MATH${idx}@@` : `<span class="ltr-run" dir="ltr">${run}</span>`);
    placeholders.forEach((html,i)=>{out=out.replace(`@@MATH${i}@@`,html);});
    return out;
  }
  function splitTableRow(line){return line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(x=>x.trim());}
  function render(md) {
    const lines=String(md||'').replace(/\r/g,'').split('\n'); let html='',i=0;
    while(i<lines.length){ let s=lines[i]; if(!s.trim()){i++;continue;}
      if(/^```/.test(s)){let lang=s.slice(3).trim(),code=[];i++;while(i<lines.length&&!/^```/.test(lines[i])){code.push(lines[i++]);}if(i<lines.length)i++;html+=`<div class="code-wrap"><div class="code-label">${escapeHtml(lang||'code')}</div><button class="copy" onclick="copyCode(this)">Copy</button><pre><code>${escapeHtml(code.join('\n'))}</code></pre></div>`;continue;}
      let displayStart=s.trim().startsWith('\\[')?'\\[':s.trim().startsWith('$$')?'$$':null;
      if(displayStart){const endDelim=displayStart==='$$'?'$$':'\\]';let math=s.trim().slice(displayStart.length),close=math.indexOf(endDelim);if(close>=0){math=math.slice(0,close);i++;}else{let chunks=[math];i++;while(i<lines.length&&!lines[i].includes(endDelim)){chunks.push(lines[i]);i++;}if(i<lines.length){chunks.push(lines[i].split(endDelim)[0]);i++;}math=chunks.join('\n');}html+=renderMath(math,true);continue;}
      if(/^\s*(---+|___+|\*\*\*+)\s*$/.test(s)){html+='<hr>';i++;continue;}
      let h=s.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);if(h){let n=h[1].length;html+=`<h${n} dir="auto">${inline(h[2])}</h${n}>`;i++;continue;}
      if(/^\s*>/.test(s)){let q=[];while(i<lines.length&&/^\s*>/.test(lines[i]))q.push(lines[i++].replace(/^\s*>\s?/,''));html+='<blockquote>'+q.map(x=>'<p dir="auto">'+inline(x)+'</p>').join('')+'</blockquote>';continue;}
      if(/^\s*[-*+]\s+/.test(s)||/^\s*\d+[.)]\s+/.test(s)){let ordered=/^\s*\d+[.)]\s+/.test(s),tag=ordered?'ol':'ul',items=[];while(i<lines.length&&(/^\s*[-*+]\s+/.test(lines[i])||/^\s*\d+[.)]\s+/.test(lines[i]))){let li=lines[i++].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/,''),task=li.match(/^\[([ xX])\]\s*(.*)/);items.push(task?`<li class="task">${task[1].toLowerCase()==='x'?'☑':'☐'} ${inline(task[2])}</li>`:`<li dir="auto">${inline(li)}</li>`);}html+=`<${tag} dir="auto">${items.join('')}</${tag}>`;continue;}
      if(s.includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])){let rows=[s];i+=2;while(i<lines.length&&lines[i].includes('|'))rows.push(lines[i++]);let head=splitTableRow(rows[0]);html+=`<div class="table-scroll"><table><thead><tr>${head.map(c=>`<th dir="auto">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>`<tr>${splitTableRow(r).map(c=>`<td dir="auto">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;continue;}
      let para=[s];i++;while(i<lines.length&&lines[i].trim()&&!/^```|^#{1,6}\s|^\s*>|^\s*[-*+]\s+|^\s*\d+[.)]\s+|^\s*\\\[|^\s*\$\$/.test(lines[i])){if(lines[i].includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1]))break;if(/^\s*(---+|___+|\*\*\*+)\s*$/.test(lines[i]))break;para.push(lines[i++]);}html+=`<p dir="auto">${inline(para.join(' '))}</p>`;
    }
    return html;
  }
  window.setMarkdown=function(text,dark){document.body.classList.toggle('dark',!!dark);document.getElementById('content').innerHTML=render(text);};
  window.copyCode=function(btn){let text=btn.parentElement.querySelector('code').innerText;if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(()=>{btn.textContent='Copied';setTimeout(()=>btn.textContent='Copy',1200);}).catch(()=>{});}};
  window.addEventListener('scroll',function(){if(window.ReaderBridge){let max=document.documentElement.scrollHeight-window.innerHeight;ReaderBridge.onScroll(max>0?window.scrollY/max:0,window.scrollY);}}, {passive:true});
})();
