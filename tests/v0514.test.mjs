import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {referenceFontSize,pulseStyle,pulseAllowed,pointTone,boardColors,largePadOpacity} from '../visualization.js';
import {canonicalFolderName,displayFolders,matchesDisplayBranch,matchesDisplayQuery} from '../library-navigation.js';
import {graphicAsset,graphicCredits} from '../library-graphics.js';
import {isRendererAsset} from '../desktop/renderer-assets.mjs';
test('component references fit screen pixels at intermediate zoom; selected component retains neutral pad colors',()=>{
 assert.ok(referenceFontSize(40,16,3,.5)>=10);
 assert.ok(referenceFontSize(18,9,2,.5)>=6);
 assert.ok(referenceFontSize(2,2,4,.5)<6);
 const pad={id:'p',ref:'U1',net:3,w:20,h:20},selection={part:'U1',net:null,selected:null};
 assert.equal(pointTone(pad,selection).color,boardColors.normal);
 assert.equal(pointTone(pad,{...selection,net:3,selected:pad}).color,boardColors.selected);
 const g={bounds:{minX:0,maxX:30,minY:0,maxY:30}};
 assert.equal(largePadOpacity(pad,g,'normal','NET31',32),.25);
 assert.equal(largePadOpacity(pad,g,'selected','NET31',32),1);
});
test('pulse is finite, adapts to zoom and excludes named ground and NC',()=>{
 assert.equal(pulseStyle(10,0,.5).alpha,0);
 assert.ok(pulseStyle(10,.5,.5).width>pulseStyle(200,.5,.5).width);
 assert.ok(pulseStyle(80,.5,.5).alpha>.49);
 assert.equal(pulseStyle(80,1,.5).active,false);
 for(const x of ['GND','AGND','NC','N/C'])assert.equal(pulseAllowed(x),false);
 assert.equal(pulseAllowed('VCC'),true);
});
test('graphic folders normalize aliases without merging plate/revision identity or inferring compatibility',()=>{
 const make=(key,category,manufacturer,family,revision)=>({key,documents:[{identityStatus:'confirmed',layout:3,category,manufacturer,family,revision}]});
 const a=make('a','Videogames','PlayStation','PS5 FAT','A'),b=make('b','Videogame','Sony','PlayStation 5 Fat','B'),c=make('c','Videogame','Sony','PS5 Slim','A');
 const groups=[a,b,c];
 assert.deepEqual(displayFolders(groups,[]),[{name:'Videogame',count:3}]);
 assert.deepEqual(displayFolders(groups,['Videogame']),[{name:'Sony',count:3}]);
 assert.deepEqual(displayFolders(groups,['Videogame','Sony']),[{name:'PlayStation 5 Fat',count:2},{name:'PlayStation 5 Slim',count:1}]);
 assert.deepEqual(groups.filter(g=>matchesDisplayBranch(g,['Videogame','Sony','PlayStation 5 Fat'])).map(g=>g.key),['a','b']);
 assert.ok(matchesDisplayQuery(b,'PS5 FAT'));assert.equal(matchesDisplayQuery(c,'PS5 FAT'),false);
 assert.equal(a.documents[0].revision,'A');assert.equal(b.documents[0].revision,'B');
 assert.equal(canonicalFolderName('_Sem codigo',2,'Notebook'),'');
});
test('graphic assets are bundled, allowed, licensed, small, and unavailable models have safe fallback',async()=>{
 for(const id of graphicCredits.logos){const path='assets/library/brand-'+id+'.svg';assert.ok(isRendererAsset(path));const svg=await readFile(new URL('../'+path,import.meta.url),'utf8');assert.match(svg,/^<svg/);assert.doesNotMatch(svg,/<script|href=/);}
 for(const {id,license,source,author} of graphicCredits.photos){const path='assets/library/'+id+'.webp';assert.ok(isRendererAsset(path));const data=await readFile(new URL('../'+path,import.meta.url));assert.equal(data.toString('ascii',8,12),'WEBP');assert.ok(data.length<100000);assert.ok(license&&source&&author);}
 assert.ok(graphicAsset(['Videogame'],'Sony').src.endsWith('brand-playstation.svg'));
 assert.ok(graphicAsset(['Videogame','Sony'],'PS3 Slim').src.endsWith('ps3-slim.webp'));
 assert.equal(graphicAsset(['Videogame','Sony'],'Modelo inexistente').src,undefined);
 assert.equal(isRendererAsset('assets/library/../icon.png'),false);
});
