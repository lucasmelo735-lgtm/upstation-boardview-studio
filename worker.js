import {parseXzz} from './parser.js';
self.onmessage=e=>{try{self.postMessage({board:parseXzz(e.data)});}catch(err){self.postMessage({error:err.message});}};
