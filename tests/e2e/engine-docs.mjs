// Documents exercised by the engine end-to-end test (tests/e2e/engine.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** A project template from src/templates/files as the IDE creates it: text files, plus PDFs as base64. */
function templateProject(id) {
  const root = fileURLToPath(new URL(`../../src/templates/files/${id}/`, import.meta.url));
  const files = {};
  const binary = {};
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.pdf')) binary[r] = fs.readFileSync(path.join(dir, e.name)).toString('base64');
      else files[r] = fs.readFileSync(path.join(dir, e.name), 'utf8');
    }
  };
  walk(root, '');
  return { files, binary };
}

const MDPI = templateProject('mdpi');
/** The MDPI template switched to a numbered journal, citing from an external .bib file. */
const mdpiWithBibtex = () => {
  const tex = MDPI.files['main.tex'];
  const start = tex.indexOf('\\begin{thebibliography}');
  const end = tex.indexOf('\\end{thebibliography}') + '\\end{thebibliography}'.length;
  return {
    ...MDPI.files,
    'main.tex': (tex.slice(0, start) + '\\bibliography{references}' + tex.slice(end))
      .replace('\\documentclass[apajournal,', '\\documentclass[agriculture,')
      .replaceAll('\\citep{', '\\cite{'),
    'references.bib': String.raw`@article{ref-journal, author={Azikiwe, Henry and Bello, Ada}, title={Title of the cited article}, journal={Journal Title}, volume={10}, pages={1--10}, year={2020}}
@book{ref-book1, author={Azikiwe, Henry and Bello, Ada}, title={Book title}, publisher={Publisher Name}, year={2021}}
@incollection{ref-book2, author={Davison, Tom E.}, title={Title of the chapter}, booktitle={Title of the book}, publisher={Publisher}, year={2019}}
@unpublished{ref-unpublish, author={Lippincott, Tim}, title={Unpublished manuscript}, note={Unpublished}, year={2019}}
@misc{ref-url, author={Harwood, John}, title={Title of the cited article}, howpublished={\url{https://www.mdpi.com}}, year={2008}}
@inproceedings{ref-proceeding, author={Fistek, Anna}, title={Title of contribution}, booktitle={Conference Name}, year={2017}}
@phdthesis{ref-thesis, author={Hutcheson, Vera H.}, title={Title of thesis}, school={Name of Institution}, year={2012}}`,
  };
};

export const DOCS = {
  macros: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage[margin=2cm]{geometry}
\usepackage{fancyhdr}\pagestyle{fancy}\fancyhead[L]{TexBrowser}\fancyhead[R]{\thepage}
\usepackage{titlesec}\titleformat{\section}{\Large\bfseries\sffamily}{\thesection}{1em}{}
\usepackage{enumitem}
\makeatletter
\newcommand\checkopt{\@ifnextchar[{\@checkopt}{\@checkopt[none]}}
\def\@checkopt[#1]{(opt=#1)}
\makeatother
\newcount\n \n=2
\begin{document}
\section{Low-level macros}\label{sec:low}
Dimexpr: \the\dimexpr 1pt*3+2pt\relax. Numexpr: \the\numexpr 7*6\relax.
Case: \ifcase\n zero\or one\or two\else many\fi. \checkopt \checkopt[x].
\begin{itemize}[leftmargin=2.4em, label=$\triangleright$]\item one \item two\end{itemize}
See Section~\ref{sec:low} and \cite{knuth,lamport}.
\bibliographystyle{plain}\bibliography{refs}
\end{document}`,
      'refs.bib': `@book{knuth, author={Donald E. Knuth}, title={The {\\TeX}book}, publisher={Addison-Wesley}, year={1984}}
@book{lamport, author={Leslie Lamport}, title={{\\LaTeX}: A Document Preparation System}, publisher={Addison-Wesley}, year={1994}}`,
    },
    expect: { status: ['success', 'warnings'], logExcludes: ['undefined references', 'Citation'], passesAtLeast: 2 },
  },
  t1fonts: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage[T1]{fontenc}
\begin{document}
\section{Café}
Ünïcödé-ish text with T1 fonts \textdegree{} \textbullet{} « guillemets ».
\end{document}`,
    },
    expect: { status: ['success', 'warnings'], fetchedIncludes: 'font:sfrm1000.pfb' },
  },
  tikz: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage{tikz}
\usetikzlibrary{arrows,positioning,shapes.geometric}
\usepackage{pgfplots}\pgfplotsset{compat=1.17}
\begin{document}
\begin{tikzpicture}[node distance=2cm]
\node[draw, circle] (a) {A};
\node[draw, rectangle, right=of a] (b) {B};
\draw[->] (a) -- (b);
\end{tikzpicture}
\begin{tikzpicture}\begin{axis}[width=6cm]\addplot {x^2};\end{axis}\end{tikzpicture}
\end{document}`,
    },
    expect: { status: ['success', 'warnings'], fetchedIncludes: 'pgf' },
  },
  biblatex: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage[backend=bibtex,style=numeric]{biblatex}
\addbibresource{refs.bib}
\begin{document}
Cite \cite{knuth}.
\printbibliography
\end{document}`,
      'refs.bib': `@book{knuth, author={Donald E. Knuth}, title={The TeXbook}, publisher={Addison-Wesley}, year={1984}}`,
    },
    expect: { status: ['success', 'warnings'], fetchedIncludes: 'biblatex', logExcludes: ['undefined references'] },
  },
  // A journal manuscript: natbib + Elsevier's Harvard style from texlive-publishers.
  // The style is only on the shelf, so BibTeX must fetch it and rerun.
  'elsarticle-harv': {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass[10pt,twocolumn]{article}
\usepackage[T1]{fontenc}
\usepackage[authoryear,round]{natbib}
\usepackage{hyperref}
\begin{document}
Safety studies \citep{douphrate2009,lowndes2024} and \citet{mcnemar1947}.
\bibliographystyle{elsarticle-harv}
\bibliography{references}
\end{document}`,
      'references.bib': String.raw`@article{douphrate2009, author={Douphrate, David I. and Rosecrance, John C.}, title={Agricultural injuries}, journal={Journal of Agromedicine}, volume={14}, pages={1--10}, year={2009}}
@inproceedings{lowndes2024, author={Lowndes, Bethany and Yoder, Aaron}, title={Tractor ingress and egress}, booktitle={Proc. ASABE AIM}, year={2024}}
@article{mcnemar1947, author={McNemar, Quinn}, title={Note on the sampling error of the difference between correlated proportions}, journal={Psychometrika}, volume={12}, number={2}, pages={153--157}, year={1947}}`,
    },
    expect: {
      status: ['success', 'warnings'],
      fetchedIncludes: 'elsarticle',
      logIncludes: ['main.bbl'],
      logExcludes: ['There were undefined citations', 'Citation `douphrate2009'],
      passesAtLeast: 2,
    },
  },
  // A style that is missing at first and added to the project afterwards: the failed
  // BibTeX run must not be remembered as done (that left citations undefined for good).
  'bst-added-later': {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage{natbib}
\begin{document}
See \citep{knuth}.
\bibliographystyle{mystyle}
\bibliography{refs}
\end{document}`,
      'refs.bib': `@book{knuth, title={The TeXbook}, author={Knuth}, year={1984}}`,
    },
    expect: { status: ['errors'], logIncludes: ['There were undefined citations'] },
    then: {
      label: 'mystyle.bst uploaded',
      files: {
        'mystyle.bst': String.raw`ENTRY { title } {} {}
FUNCTION {default.type} { "\bibitem[Knuth(1984)]{" cite$ * "} " * title * write$ newline$ }
FUNCTION {book} { default.type }
READ
FUNCTION {begin.bib} { "\begin{thebibliography}{9}" write$ newline$ }
EXECUTE {begin.bib}
ITERATE {call.type$}
FUNCTION {end.bib} { "\end{thebibliography}" write$ newline$ }
EXECUTE {end.bib}`,
      },
      expect: { status: ['success', 'warnings'], stepsInclude: 'bibtex8', logExcludes: ['There were undefined citations'] },
    },
  },
  elsarticle: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass[preprint,12pt]{elsarticle}
\begin{document}
\begin{frontmatter}
\title{A test manuscript}
\author{A. N. Author}
\begin{abstract}Abstract text.\end{abstract}
\end{frontmatter}
As shown in \cite{knuth}.
\bibliographystyle{elsarticle-num}
\bibliography{refs}
\end{document}`,
      'refs.bib': `@book{knuth, author={Donald E. Knuth}, title={The TeXbook}, publisher={Addison-Wesley}, year={1984}}`,
    },
    // The elsarticle bundle may already be mounted by the previous document, so check
    // what was loaded rather than what was fetched.
    expect: { status: ['success', 'warnings'], logIncludes: ['elsarticle.cls', 'main.bbl'], logExcludes: ['There were undefined citations', 'not found'] },
  },
  xelatex: {
    engine: 'xetex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\usepackage{fontspec}
\begin{document}
\section{XeLaTeX}
Unicode: ‘quotes’ — dash, café, naïve, Ελληνικά? $E=mc^2$.
\end{document}`,
    },
    expect: { status: ['success', 'warnings'] },
  },
  errors: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\begin{document}
Hello \undefinedmacro{} world.
\end{document}`,
    },
    expect: { status: ['errors'], logIncludes: ['Undefined control sequence'] },
  },
  multifile: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\documentclass{report}
\usepackage{graphicx}
\usepackage{makeidx}\makeindex
\begin{document}
\tableofcontents
\include{chapters/intro}
\input{chapters/body.tex}
\printindex
\end{document}`,
      'chapters/intro.tex': String.raw`\chapter{Intro}Intro text\index{intro}.`,
      'chapters/body.tex': String.raw`\chapter{Body}\includegraphics[width=2cm]{img/dot.png}\index{body}`,
    },
    binary: { 'img/dot.png': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
    expect: { status: ['success', 'warnings'], passesAtLeast: 2 },
  },
  // A real-world academic CV preamble: optional newtx via \IfFileExists (must be fetched,
  // not silently replaced by the fallback), Times metrics from an engine font collection,
  // TeX Gyre, microtype, lastpage (needs a rerun), enumitem with beginpenalty.
  cv: {
    engine: 'pdftex',
    files: {
      'main.tex': String.raw`\PassOptionsToPackage{dvipsnames}{xcolor}
\documentclass[11pt,letterpaper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\IfFileExists{newtxtext.sty}{\usepackage{newtxtext,newtxmath}}{\usepackage{mathptmx}}
\usepackage{microtype}
\usepackage[letterpaper,top=0.8in,bottom=0.85in,left=0.85in,right=0.85in,footskip=0.4in]{geometry}
\usepackage{needspace,enumitem,titlesec,fancyhdr,lastpage}
\usepackage[dvipsnames]{xcolor}
\usepackage{hyperref}
\definecolor{accent}{RGB}{25,55,105}
\newcommand{\monthyear}{\ifcase\month\or January\or February\or March\or April\or May\or June\or
  July\or August\or September\or October\or November\or December\fi\ \number\year}
\pagestyle{fancy}\fancyhf{}\renewcommand{\headrulewidth}{0pt}
\fancyfoot[C]{\footnotesize Updated \monthyear}
\fancyfoot[R]{\footnotesize Page \thepage\ of \pageref*{LastPage}}
\titleformat{\section}{\large\scshape\bfseries\color{accent}}{}{0pt}{}[{\titlerule[0.6pt]}]
\makeatletter
\newcommand{\cvkeep}{\par\if@nobreak\else\needspace{4\baselineskip}\fi}
\makeatother
\newcommand{\detail}[1]{\par\noindent\hspace*{1.2em}\parbox{\dimexpr\linewidth-1.2em}{#1}\par}
\newenvironment{yearlist}{\begin{itemize}[leftmargin=6.2em,labelwidth=5.7em,labelsep=0.5em,
  align=left,topsep=2pt,itemsep=2pt,parsep=0pt,beginpenalty=10000]}{\end{itemize}}
\begin{document}
{\LARGE\bfseries\scshape A. N. Author}
\section{Education}
\cvkeep\textbf{Ph.D., Something} \hfill 2025 -- Present
\detail{Advisors: Dr.\ One and Dr.\ Two --- 95\%, 2\,cm, $\alpha+\beta$}
\begin{itemize}[leftmargin=2.4em,label=\textbullet]\item Item\end{itemize}
\section{Honors}
\begin{yearlist}\item[2026] Champion \item[2021] Finalist\end{yearlist}
\end{document}`,
    },
    expect: { status: ['success', 'warnings'], fetchedIncludes: 'newtx', logIncludes: ['newtxtext.sty', 'lastpage.sty'], logExcludes: ['mathptmx.sty'], passesAtLeast: 2 },
  },
  // The MDPI journal template exactly as the New Project dialog creates it. Its class
  // needs verse (texlive-humanities) and bbm (fonts-extra) from the shelf, apacite's
  // language file (requested only in a warning) and its logos as PDF (no EPS conversion).
  mdpi: {
    engine: 'pdftex',
    files: MDPI.files,
    binary: MDPI.binary,
    expect: {
      status: ['success', 'warnings'],
      logIncludes: ['verse.sty', 'bbm.sty', 'english.apc', 'Definitions/logo-mdpi.pdf', 'Definitions/logo-orcid.pdf'],
      logExcludes: ['not found', 'There were undefined references', 'There were undefined citations'],
      passesAtLeast: 2,
    },
  },
  // ...switched to a numbered journal with an external .bib: BibTeX has to find the
  // style the class picks by its relative path, Definitions/mdpi.bst.
  'mdpi-bibtex': {
    engine: 'pdftex',
    files: mdpiWithBibtex(),
    binary: MDPI.binary,
    expect: {
      status: ['success', 'warnings'],
      stepsInclude: 'bibtex8',
      logIncludes: ['main.bbl'],
      logExcludes: ['not found', 'There were undefined citations'],
    },
  },
  lualatex: {
    engine: 'luatex',
    files: {
      'main.tex': String.raw`\documentclass{article}
\begin{document}
Hello from Lua\TeX: \directlua{tex.print(6*7)}.
\end{document}`,
    },
    // Not available in the TeX Live 2022 BusyTeX build (see scripts/fetch-engine.mjs).
    expect: { error: 'not available' },
  },
};
