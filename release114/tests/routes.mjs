import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const {default:worker}=await import(pathToFileURL(path.resolve(process.argv[2],'_worker.js')))
const env={ASSETS:{fetch:async req=>new Response(req.url)}}
for(const suffix of ['/','/studio?projects=1&xr=23','/api/session?x=2','/index.html?coach=best','/flighttrace/']){
 const response=await worker.fetch(new Request('https://www.swort.org'+suffix),env,{})
 assert.equal(response.status,308)
 assert.equal(response.headers.get('location'),'https://swort.org'+suffix)
}
for(const [from,to] of [['/','/hub'],['/index.html','/studio'],['/?desk=power','/studio?desk=power']]){
 const response=await worker.fetch(new Request('https://swort.org'+from),env,{})
 assert.equal(await response.text(),'https://swort.org'+to)
}
console.log('PASS 5 redirects preserving path and query and 3 apex routes with a local static asset stub')
