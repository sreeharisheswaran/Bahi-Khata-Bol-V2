const paths = {
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  users:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M17 4a4 4 0 0 1 0 7 M21 21v-2a4 4 0 0 0-3-4',
  ledger:'M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z M4 17h15 M9 7h6 M9 11h4',
  report:'M3 3v17h18 M7 16v-4 M12 16V7 M17 16v-7',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9z M10 21h4',
  gear:'M9 3l1-1h4l1 3 3 1 2-1 2 4-2 2v3l2 2-2 4-3-1-2 1-1 2h-4l-1-3-3-1-2 1-2-4 2-2v-3L2 8l2-4 3 1z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M8 22h8',
  plus:'M12 5v14 M5 12h14', arrow:'M5 12h14 M14 7l5 5-5 5', diagonal:'M6 18L18 6 M7 6h11v11',
  wallet:'M3 7l14-4v4 M4 7h16v14H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z M20 11h-5v5h5',
  collect:'M12 3v12 M8 11l4 4 4-4 M4 16v4h16v-4', calendar:'M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5',
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
  moon:'M20 15a8 8 0 0 1-11-11A9 9 0 1 0 20 15z', menu:'M3 6h18 M3 12h18 M3 18h18',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M15 15l6 6', close:'M6 6l12 12 M18 6L6 18',
  shop:'M3 10l2-6h14l2 6 M3 10c0 4 5 4 6 0 0 4 6 4 6 0 1 4 6 4 6 0 M5 13v7h14v-7 M9 20v-5h4v5',
  chevron:'M9 5l7 7-7 7', back:'M19 12H5 M10 7l-5 5 5 5', down:'M5 9l7 7 7-7', keyboard:'M2 5h20v14H2z M5 9h1 M9 9h1 M13 9h1 M17 9h1 M7 15h10',
  check:'M4 12l5 5L20 6', clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2',
  sound:'M3 9h4l5-5v16l-5-5H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
  download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4', edit:'M4 16L16 4l4 4L8 20l-5 1z M13 7l4 4',
  receipt:'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1z M8 8h8 M8 12h8 M8 16h5',
  pulse:'M2 12h4l3-7 5 14 3-7h5', lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3',
  stop:'M6 6h12v12H6z', sparkles:'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z M19 3v4 M17 5h4',
  home:'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  play:'M7 5l12 7-12 7z',
  globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  warning:'M12 9v4 M12 17h.01 M10.3 3.9L1.8 18.2A1.7 1.7 0 0 0 3.3 21h17.4a1.7 1.7 0 0 0 1.5-2.8L13.7 3.9a1.7 1.7 0 0 0-3.4 0z',
  chat:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  trend:'M3 17l6-6 4 4 8-8 M15 7h6v6',
};
export function icon(name,size=20) {
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), p=document.createElementNS(ns,'path');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'})) svg.setAttribute(k,v);
  p.setAttribute('d',paths[name] || paths.ledger); svg.append(p); return svg;
}
