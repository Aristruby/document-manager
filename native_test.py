"""Run the real macOS bridge against a disposable library and a loopback model."""
import pathlib,subprocess,tempfile,shutil,json,threading,http.server
requests=[]
class Model(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  if self.path=='/images':
   import base64
   assert json.loads(self.rfile.read(int(self.headers['Content-Length'])))['prompt']=='山川'
   assert not self.headers.get('Authorization')
   self.send_response(200)
   self.end_headers()
   self.wfile.write(json.dumps({'data':[{'b64_json':base64.b64encode(pathlib.Path('web/icon.png').read_bytes()).decode()}]}).encode())
   return
  assert self.path=='/v1/chat/completions'
  assert self.headers.get('Authorization')=='Bearer synthetic-native-test'
  data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  requests.append(data['messages'][1]['content'])
  self.send_response(200)
  self.end_headers()
  answer='共识 [1.1]，分歧 [2.1]'
  if '本次目标字数' in data['messages'][1]['content']:
   assert '严格基于材料' not in data['messages'][0]['content']
   answer='清晨，我推开窗户。'
  self.wfile.write(json.dumps({'choices':[{'message':{'content':answer}}]}).encode())
server=http.server.HTTPServer(('127.0.0.1',0),Model)
threading.Thread(target=server.serve_forever,daemon=True).start()
src=pathlib.Path('App.swift').read_text()
with tempfile.TemporaryDirectory() as tmp:
 app=pathlib.Path(tmp)/'Test.app'
 shutil.copytree('文枢.app',app)
 for ext in ['doc','docx']:
  subprocess.run(['textutil','-convert',ext,'-output',tmp+'/test.'+ext,'-stdin'],input=('中文文稿测试\n'+('长文。'*6200 if ext=='docx' else '旧版格式')+'末尾证据').encode(),check=True)
 shutil.copy(tmp+'/test.docx',tmp+'/copy.docx')
 pathlib.Path(tmp+'/bad.docx').write_text('bad')
 src=src.replace('studio.wenshu.preview.credentials','studio.wenshu.test.'+pathlib.Path(tmp).name)
 src=src.replace('let dir = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("WenshuPreview")','let dir=URL(fileURLWithPath:"'+tmp+'")')
 src=src[:src.index('        let panel = NSSavePanel()')] + """
        return dir.appendingPathComponent((title=="test" ? "copied":title)+"."+ext)
    }
    """ +src[src.index('private func richText'):]
 src=src[:src.index('let panel=NSOpenPanel')] + '''
                let view=NSTextView(frame:NSMakeRect(0,0,400,500))
                let pdf=PDFDocument()
                for i in 1...2 {
                    view.string="测试页面 "+String(i)
                    let data=view.dataWithPDF(inside:view.bounds)
                    pdf.insert(PDFDocument(data:data)!.page(at:0)!,at:i-1)
                }
                let img=NSImage(size:NSMakeSize(600,400),flipped:false){ rect in
                    NSColor.white.setFill();rect.fill()
                    ("Scanned document" as NSString).draw(at:NSPoint(x:30,y:40),withAttributes:[.font:NSFont.systemFont(ofSize:42)])
                    return true
                }
                pdf.insert(PDFPage(image:img)!,at:2)
                pdf.write(to:dir.appendingPathComponent("test.pdf"))
                let urls=["test.docx","test.doc","test.pdf","bad.docx","copy.docx"].map{dir.appendingPathComponent($0)}
                replyHandler(urls.map{url in
                '''+src[src.index('let token=UUID'):]
 src=src.replace('window.makeKeyAndOrderFront(nil)','''window.orderBack(nil); Task {
          do {
              let base="https://api.deepseek.com", full=base+"/chat/completions"
              let legacy=Credentials.model(base)
              try Credentials.write(legacy,value:"fixture-key")
              let resolved=try Credentials.token(for:full)
              precondition(resolved=="fixture-key")
              let other=try Credentials.account(for:base+".example.org/chat/completions")
              precondition(other != legacy)
              try Credentials.write(Credentials.account(for:full),value:"")
              let stillPresent=try Credentials.contains(legacy)
              precondition(!stillPresent)
          }catch{fatalError("fixture failure")}
          for base in ["https://api.deepseek.com", "https://api.deepseek.com/", "https://api.deepseek.com/chat/completions"] {
              precondition(chatEndpoint(base)?.absoluteString == "https://api.deepseek.com/chat/completions")
          }
          precondition(chatEndpoint("https://example.com/custom?x=1")?.absoluteString == "https://example.com/custom?x=1")
          precondition(chatEndpoint("https://api.openai.com")?.path == "/v1/chat/completions")
          precondition(chatEndpoint("http://api.deepseek.com") == nil)
          try? await Task.sleep(nanoseconds:1000000000)
          do {
            let value=try await self.view.callAsyncJavaScript("""
            const wait=ms=>new Promise(r=>setTimeout(r,ms)),q=s=>document.querySelector(s)
            const click=a=>{let el=q('[data-a="'+a+'"]');if(!el)throw Error(a+': '+q('#toast').innerText);el.click()}
            const until=async f=>{for(let i=0;i<350;i++){if(f())return;await wait(60)}throw Error('timeout '+document.body.innerText.slice(-300))}
            click("settings")
            if(!q('#url').value){
            q('#url').value='http://127.0.0.1:PORT/v1'
            q('#model').value='test';q('#key').value='synthetic-native-test';click('config')
            await until(()=>!q('#model'))
            click('open:0')
            q('#text').focus()
            document.execCommand('insertText',false,'退出前输入')
            const total=q('#count').textContent
            const selection=getSelection()
            for(let i=0;i<3;i++)selection.modify('extend','backward','character')
            await until(()=>q('#count').textContent.includes('选中 3 字'))
            click('statistics')
            if(!q('.dialog').textContent.includes('选区字数统计'))throw Error('missing selection statistics')
            click('close')
            selection.removeAllRanges()
            await until(()=>q('#count').textContent===total)
            return 'saved'
            }
            if(!JSON.parse(await window.webkit.messageHandlers.host.postMessage({op:'load'})).docs.find(d=>d.id===0).html.includes('退出前输入'))throw Error('edit lost on quit')
            await until(()=>!q('#forgetKey').hidden)
            click('config');await until(()=>!q('#model'))
            click('open:0');click('ai');click('ask:2')
            q('#prompt').value='用第一人称扩写至一百字'
            q('#prompt').dispatchEvent(new Event('input'))
            click('send');await until(()=>q('#progress').innerText.includes('未达目标'))
            if(q('.response').textContent!=='清晨，我推开窗户。')throw Error('unexpected expansion')
            click('go:home')
            click("import");await until(()=>q('#queue'));click('runBatch')
            await until(()=>q('[data-a="batchAI"]'))
            const result=q('#report').textContent+' '+q('#queue').innerText
            click('batchAI');click('send');await until(()=>q('.response a')||q('#progress')?.innerText.includes('HTTP'))
            const ai=q('.response').innerHTML
            click('send');click('cancelAI');await until(()=>q('#progress').innerText.includes('已停止'))
            click('settings');await until(()=>!q('#forgetKey').hidden)
            q('#clearKey').click();click('config');await until(()=>!q('#model'))
            click('hide');click('new');await until(()=>q('#text'))
            click('split');q('#results button').click()
            await until(()=>q('#sidePDF')?.naturalWidth)
            click('rnext');q('.fragment button').click()
            await wait(200)
            for (const ext of ['docx','pdf','md','txt']){
                q('.exportBtn').click()
                q('.exportChoices [data-a$=":'+ext+'"]').click()
                await until(()=>!q('.exportChoices'))
            }
            click('go:home')
            click('open:0')
            click('ai');click('draw');click('draw-art')
            q('#artURL').value='http://127.0.0.1:PORT/images'
            q('#drawPrompt').value='山川';click('generate')
            await until(()=>q('#picture img')?.naturalWidth)
            click('draw-map');click('exampleMap')
            await until(()=>q('#picture img')?.naturalWidth)
            click('addImage');await until(()=>q('#text img')?.naturalWidth)
            const before=q('#text').textContent
            q('#text').focus()
            getSelection().collapse(q('#text p').firstChild,3)
            click('insertPictures')
            await until(()=>document.querySelectorAll('#text img').length===3)
            if(q('#text').textContent!==before||q('#text img').alt!=='icon')throw Error('manual insert failed')
            click('go:home');click('open:0')
            await until(()=>[...document.querySelectorAll('#text img')].filter(img=>img.naturalWidth).length===3)
            for(const ext of ['docx','pdf','md','txt']){
                click('export:0');click('writeFile:0:'+ext)
                await until(()=>!q('.exportChoices'))
            }
            q('#text img').click()
            const preview=q('#imageFrame img')
            const width=preview.width
            click('larger')
            if(preview.width<=width)throw Error('zoom failed')
            click('exitPreview')
            for(let i=0;i<2;i++){
                q('#text img').click()
                click('deletePicture')
            }
            const originalText=q('#text').textContent
            q('#text img').click()
            click('deletePicture')
            if(q('#text img')||q('#text').textContent!==originalText)throw Error('image deletion failed')
            q('#restoreImage').click()
            await until(()=>q('#text img'))
            q('#text img').click()
            q('#imageFrame').dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true}))
            if(q('#text img')||q('#text').textContent!==originalText)throw Error('keyboard deletion failed')
            click('go:home')
            const findWord=()=>[...document.querySelectorAll('.row[data-a]')].filter(r=>r.querySelector('.W')&&r.querySelector('b').textContent==='test')
            findWord().at(-1).click()
            q('#title').value='长文测试'
            q('#title').dispatchEvent(new Event('input'))
            q('.exportBtn').click()
            q('.exportChoices [data-a$=":pdf"]').click()
            await until(()=>!q('.exportChoices'))
            click('go:home')
            q('.row[data-a] .PDF').closest('.row').click()
            q('.exportBtn').click()
            q('.exportChoices button').click()
            await until(()=>!q('.exportChoices'))
            return result+' '+ai
            """,arguments:[:],in:nil,contentWorld:.page)
            print(value as Any)
          }catch{print(error)}
          NSApp.terminate(nil)
        }'''.replace('PORT',str(server.server_port))).replace('NSApp.activate(ignoringOtherApps:true)','')
 src=src[:src.index('let picker = NSOpenPanel()')] + '''
                let urls = ["icon.png","0.jpg"].map{Bundle.main.resourceURL!.appendingPathComponent($0)}
                ''' + src[src.index('let options: [CFString:Any] = [',src.index('case "chooseImages"')):]
 pathlib.Path(tmp+'/Test.swift').write_text(src)
 subprocess.run(['swiftc','-parse-as-library',tmp+'/Test.swift','-o',str(app)+'/Contents/MacOS/Wenshu'],check=True)
 for _ in range(2):
  subprocess.run([str(app)+'/Contents/MacOS/Wenshu'],timeout=60,check=True)
  assert 'synthetic-native-test' not in pathlib.Path(tmp+'/library.json').read_text()
 db=json.loads(pathlib.Path(tmp+'/library.json').read_text())
 print(len(requests),[(x['title'],x.get('ocr'),x.get('blank')) for x in db['docs'][:4]])
 assert '<img' not in next(x for x in db['docs'] if x['id']==0)['html']
 assert len(requests)>=3 and any('长文。末尾证据' in s for s in requests)
 assert len(db['docs'])==15 and '第 2 页' in db['docs'][0]['html'] and 'data-pidref' in db['docs'][0]['html']

 folder=pathlib.Path(tmp)
 for title,expected in [('城市与自然的共生之道','雨水'),('无标题文稿','第 2 页')]:
  for ext in ['txt','md']:
   value=(folder/(title+'.'+ext)).read_text()
   assert expected in value and title in value
  if expected=='雨水':
   import zipfile
   import xml.etree.ElementTree as ET
   archive=zipfile.ZipFile(folder/(title+'.docx'))
   for part in ['word/document.xml','word/_rels/document.xml.rels','[Content_Types].xml']:
    ET.fromstring(archive.read(part))
   media=[p for p in archive.namelist() if p.startswith('word/media/') and p.endswith('.png')]
   assert len(media)==3,media
   assert archive.read(media[0]).startswith(b'\x89PNG')
   assert b'/Image' in (folder/(title+'.pdf')).read_bytes()
   assert 'data:image/png;base64,' in (folder/(title+'.md')).read_text()
  word=subprocess.check_output(['textutil','-convert','txt','-stdout',str(folder/(title+'.docx'))]).decode()
  assert expected in word and title in word,word[:120]
  subprocess.run(['swift','-e','import PDFKit;let pdf=PDFDocument(url:URL(fileURLWithPath:CommandLine.arguments[1]))!; precondition(pdf.pageCount>0 && pdf.string!.contains(CommandLine.arguments[2]))',str(folder/(title+'.pdf')),expected],check=True)
 subprocess.run(['swift','-e','import PDFKit;let pdf=PDFDocument(url:URL(fileURLWithPath:CommandLine.arguments[1]))!;print("pages:",pdf.pageCount);precondition(pdf.pageCount>1 && pdf.string!.contains("末尾证据"))',str(folder/'长文测试.pdf')],check=True)
 assert (folder/'copied.pdf').read_bytes()==(folder/next(x['pdf'] for x in db['docs'] if x.get('pdf'))).read_bytes()
 print('export verification passed')
