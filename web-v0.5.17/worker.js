import {parseBoard} from './formats.js';
self.onmessage=e=>{try{const {bytes,name,key}=e.data;self.postMessage({board:parseBoard(bytes,name,key)});}catch(err){self.postMessage({error:err.message,code:err.code});}};
