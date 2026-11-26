import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Resvg} from '@resvg/resvg-js';
import {WorldMapView} from '../apps/web/src/Map';
import type {WorldDto} from '@aether/shared';

// Standalone asset from the actual React SVG; this is not a browser screenshot.
const response=await fetch('http://127.0.0.1:3001/api/v1/world',{signal:AbortSignal.timeout(5000)});
if(!response.ok)throw new Error('Local world API is required for the map asset preview');
const world=await response.json() as WorldDto;
const css=await readFile('apps/web/src/styles.css','utf8');
const mapCss=css.slice(css.indexOf('.coastal-shelf'),css.indexOf('.map-legend')).replaceAll('var(--font-display)','Georgia');
await mkdir('artifacts',{recursive:true});
for(const layer of ['terrain','political'] as const){
  const markup=renderToStaticMarkup(createElement(WorldMapView,{world,selected:null,onSelect:()=>{},layer,highlightedState:null}));
  const start=markup.indexOf('<svg'),end=markup.indexOf('</svg>',start)+6;
  let svg=markup.slice(start,end).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="940" height="740" ');
  const opening=svg.indexOf('>')+1;
  svg=svg.slice(0,opening)+`<style>${mapCss}</style>`+svg.slice(opening);
  const raster=new Resvg(svg,{background:'#203c46',fitTo:{mode:'width',value:1504},font:{defaultFontFamily:'Georgia'}}).render();
  await writeFile(`artifacts/aether-map-${layer}.svg`,svg);
  await writeFile(`artifacts/aether-map-${layer}.png`,raster.asPng());
}
console.log('React SVG haritasından fiziki/siyasi PNG ve SVG çıktı alındı. Tarayıcı ekran görüntüsü değildir; önizleme fontu Georgia olabilir.');
