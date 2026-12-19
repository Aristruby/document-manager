import Cocoa
import ImageIO
import WebKit
import PDFKit
import CryptoKit
import Vision
import UniformTypeIdentifiers

import Security

enum Credentials {
    private static func query(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "studio.wenshu.preview.credentials",
         kSecAttrAccount as String: account]
    }

    static func model(_ address: String) -> String {
        "model:" + Data(SHA256.hash(data: Data(address.utf8))).base64EncodedString()
    }

    // Only share credentials across these exact HTTPS addresses on the official service.
    static let deepSeekURLs = ["", "/", "/chat/completions", "/v1", "/v1/", "/v1/chat/completions"]
        .map { "https://api.deepseek.com" + $0 }

    static func account(for address: String) throws -> String {
        let exact = model(address)
        guard deepSeekURLs.contains(address) else { return exact }
        if try contains(exact) { return exact }
        let matches = try deepSeekURLs.map(model).filter { try contains($0) }
        if matches.count == 1 { return matches[0] }
        return matches.isEmpty ? model(deepSeekURLs[0]) : exact
    }

    static func token(for address: String) throws -> String? {
        let token = try read(account(for: address))?.trimmingCharacters(in: .whitespacesAndNewlines)
        if deepSeekURLs.contains(address) && (token ?? "").isEmpty {
            throw NSError(domain:"Wenshu",code:401,userInfo:[NSLocalizedDescriptionKey:"未找到 DeepSeek 密钥，请在模型设置中填写 API Key。"])
        }
        return token
    }

    private static func check(_ status: OSStatus) throws {
        guard status != errSecSuccess else { return }
        let message = SecCopyErrorMessageString(status, nil) as String? ?? String(status)
        throw NSError(domain: NSOSStatusErrorDomain, code: Int(status),
                      userInfo: [NSLocalizedDescriptionKey: "钥匙串操作失败：" + message])
    }

    static func contains(_ account: String) throws -> Bool {
        let status = SecItemCopyMatching(query(account) as CFDictionary, nil)
        if status == errSecItemNotFound { return false }
        try check(status)
        return true
    }

    static func read(_ account: String) throws -> String? {
        var q = query(account)
        q[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        try check(status)
        guard let data = item as? Data else { throw CocoaError(.fileReadCorruptFile) }
        return String(decoding: data, as: UTF8.self)
    }

    static func write(_ account: String, value: String) throws {
        let q = query(account)
        if value.isEmpty {
            let status = SecItemDelete(q as CFDictionary)
            if status != errSecItemNotFound { try check(status) }
            return
        }
        let update = [kSecValueData as String: Data(value.utf8)]
        let status = SecItemUpdate(q as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var item = q
            item[kSecValueData as String] = Data(value.utf8)
            item[kSecAttrLabel as String] = account == "weread" ? "文枢 · 微信读书" : "文枢 · 模型 API"
            try check(SecItemAdd(item as CFDictionary, nil))
        } else {
            try check(status)
        }
    }
}

// Resolve the HTTP route independently of the address used to store the key.
func chatEndpoint(_ address: String) -> URL? {
    guard var parts = URLComponents(string: address), let host = parts.host?.lowercased(),
          parts.user == nil, parts.password == nil,
          parts.scheme == "https" || (parts.scheme == "http" && ["localhost","127.0.0.1"].contains(host))
    else { return nil }
    let path = parts.percentEncodedPath
    if path.isEmpty || path == "/" {
        switch host {
        case "api.deepseek.com": parts.path = "/chat/completions"
        case "api.openai.com": parts.path = "/v1/chat/completions"
        default: break
        }
    } else if path == "/v1" || path == "/v1/" {
        parts.path = "/v1/chat/completions"
    }
    return parts.url
}

@main @MainActor class Workspace: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var files=[String:URL]()
    var requestTask:Task<Void,Never>?
    var window:NSWindow!
    var view:WKWebView!
    let dir = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("WenshuPreview")
    var db:URL { dir.appendingPathComponent("library.json") }
    static func main(){
        let app=NSApplication.shared
        let owner=Workspace()
        app.delegate=owner
        app.setActivationPolicy(.regular)
        withExtendedLifetime(owner){app.run()}
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let view else { return .terminateNow }
        view.callAsyncJavaScript(
            "return window.flushWenshu ? await window.flushWenshu() : true",
            arguments: [:], in: nil, in: .page
        ) { result in
            if case .success(let value) = result, value as? Bool == true {
                sender.reply(toApplicationShouldTerminate: true)
                return
            }
            let alert = NSAlert()
            alert.messageText = "无法确认文稿已保存"
            alert.informativeText = "继续编辑可重试保存。直接退出可能丢失最近的修改。"
            alert.addButton(withTitle:"继续编辑")
            alert.addButton(withTitle:"仍然退出")
            sender.reply(toApplicationShouldTerminate: alert.runModal() == .alertSecondButtonReturn)
        }
        return .terminateLater
    }
    func applicationDidFinishLaunching(_ n:Notification){
        let main=NSMenu()
        func menu(_ title:String,_ items:[(String,String,String)]){
            let m=NSMenu(title:title)
            main.addItem(withTitle:title,action:nil,keyEquivalent:"").submenu=m
            for (t,s,k) in items { m.addItem(withTitle:t,action:NSSelectorFromString(s),keyEquivalent:k) }
        }
        menu("文枢",[("退出文枢","terminate:","q")])
        menu("窗口",[("关闭","performClose:","w"),("最小化","performMiniaturize:","m")])
        menu("编辑",[("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")])
        NSApp.mainMenu=main
        let f=NSScreen.main!.visibleFrame
        window=NSWindow(contentRect:NSMakeRect(0,0,min(1340,f.width-44),min(864,f.height-60)),styleMask:[.titled,.closable,.resizable,.miniaturizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.delegate=self
        window.title="文枢"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent=true
        window.minSize=NSMakeSize(980,640)
        window.isReleasedWhenClosed=false
        let config=WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"host")
        view=WKWebView(frame:.zero,configuration:config)
        view.navigationDelegate=self
        window.contentView=view
        let root=Bundle.main.resourceURL!
        view.loadFileURL(root.appendingPathComponent("index.html"),allowingReadAccessTo:root)
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.lastPathComponent=="index.html" && action.request.url?.isFileURL==true ? .allow:.cancel)
    }
    private func destination(_ title: String, ext: String) -> URL? {
        let panel = NSSavePanel()
        panel.title = "导出文稿"
        panel.prompt = "导出"
        panel.canCreateDirectories = true
        panel.isExtensionHidden = false
        if let type = UTType(filenameExtension: ext) {
            panel.allowedContentTypes = [type]
        }
        panel.nameFieldStringValue = title + "." + ext
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func richText(_ html: String) throws -> NSAttributedString {
        // AppKit's HTML reader does not reliably load embedded data URLs.
        let source = NSMutableString(string:html)
        let pattern = try NSRegularExpression(pattern:#"<img\b[^>]*?src="data:image/png;base64,([A-Za-z0-9+/=]+)"[^>]*>"#)
        var pictures = [(String,Data)]()
        for match in pattern.matches(in:html,range:NSRange(location:0,length:source.length)).reversed() {
            guard let bytes=Data(base64Encoded:source.substring(with:match.range(at:1))) else { continue }
            let marker=UUID().uuidString
            pictures.append((marker,bytes))
            source.replaceCharacters(in:match.range,with:marker)
        }
        let article = try NSMutableAttributedString(data:Data((source as String).utf8),options:[
            .documentType:NSAttributedString.DocumentType.html,
            .characterEncoding:String.Encoding.utf8.rawValue
        ],documentAttributes:nil)
        for (marker,bytes) in pictures {
            let range=(article.string as NSString).range(of:marker)
            guard range.location != NSNotFound, let image=NSImage(data:bytes) else {continue}
            let size=image.size
            let scale=min(1,420/size.width,560/size.height)
            image.size=NSSize(width:size.width*scale,height:size.height*scale)
            let wrapper=FileWrapper(regularFileWithContents:bytes)
            wrapper.preferredFilename=marker+".png"
            let attachment=NSTextAttachment(fileWrapper:wrapper)
            attachment.attachmentCell=NSTextAttachmentCell(imageCell:image)
            article.replaceCharacters(in:range,with:NSAttributedString(attachment:attachment))
        }
        return article
    }

    private func printOperation(_ article: NSAttributedString) -> NSPrintOperation {
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize = NSSize(width:595,height:842)
        info.leftMargin=54; info.rightMargin=54
        info.topMargin=54; info.bottomMargin=54
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isVerticallyCentered=false
        let page=NSTextView(frame:NSRect(x:0,y:0,width:487,height:734))
        page.isHorizontallyResizable=false
        page.isVerticallyResizable=true
        page.textContainer?.widthTracksTextView=true
        page.textStorage?.setAttributedString(article)
        page.sizeToFit()
        return NSPrintOperation(view:page,printInfo:info)
    }

    private func exportData(_ p:[String:String], ext:String) throws -> Data {
        if ext == "md" || ext == "txt" { return Data((p["text"] ?? "").utf8) }
        if ext == "pdf", let source = p["pdf"], let id = UUID(uuidString:source) {
            return try Data(contentsOf:dir.appendingPathComponent(id.uuidString),options:.mappedIfSafe)
        }
        let article = try richText(p["html"] ?? "")
        if ext == "docx" {
            return try article.data(from:NSRange(location:0,length:article.length),
                                    documentAttributes:[.documentType:NSAttributedString.DocumentType.officeOpenXML])
        }
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".pdf")
        defer { try? FileManager.default.removeItem(at:temp) }
        let op = printOperation(article)
        op.showsPrintPanel=false
        op.showsProgressPanel=false
        op.printInfo.jobDisposition = .save
        op.printInfo.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL]=temp
        guard op.run(), let pdf=PDFDocument(url:temp), pdf.pageCount>0 else {
            throw NSError(domain:"Wenshu",code:1,userInfo:[NSLocalizedDescriptionKey:"生成 PDF 失败，请重试"])
        }
        return try Data(contentsOf:temp)
    }

    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
        let p=message.body as! [String:String]
        do {
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            switch p["op"] {
            case "hasKey", "storeKey":
                let account = try p["provider"] == "weread" ? "weread" : Credentials.account(for: p["url"] ?? "")
                if p["op"] == "hasKey" {
                    replyHandler(try Credentials.contains(account), nil)
                } else if let value = p["value"] {
                    try Credentials.write(account, value: value)
                    replyHandler(true, nil)
                } else { replyHandler(nil, "缺少密钥参数") }
            case "load":
                let backup=dir.appendingPathComponent("before-batch-v2.json")
                if FileManager.default.fileExists(atPath:db.path) && !FileManager.default.fileExists(atPath:backup.path) {
                    try FileManager.default.copyItem(at:db,to:backup)
                }
                replyHandler(FileManager.default.fileExists(atPath:db.path) ? try String(contentsOf:db,encoding:.utf8):"",nil)
            case "save":
                try p["data"]!.write(to:db,atomically:true,encoding:.utf8)
                replyHandler(true,nil)
            case "drag":
                if let ev=NSApp.currentEvent,ev.type == .leftMouseDown {window.performDrag(with:ev)}
                replyHandler(true,nil)
            case "import":
                let panel=NSOpenPanel()
                panel.allowsMultipleSelection=true
                panel.allowedContentTypes=["pdf","docx","doc","txt","md"].compactMap{UTType(filenameExtension:$0)}
                guard panel.runModal() == .OK else {replyHandler(nil,nil);return}
                files.removeAll()
                replyHandler(panel.urls.map{url in
                    let token=UUID().uuidString
                    files[token]=url
                    return ["token":token,"name":url.lastPathComponent]
                },nil)
            case "readFile","indexPDF":
                let old=p["op"]=="indexPDF"
                let file=old ? UUID(uuidString:p["token"] ?? "").map{dir.appendingPathComponent($0.uuidString)} : files[p["token"] ?? ""]
                guard let url=file else {replyHandler(nil,"请重新选择文件");return}
                let folder=dir, ocr=p["ocr"]=="yes", known=Set((p["known"] ?? "").split(separator:",").map(String.init))
                Task {
                    do {
                        var result=try await Task.detached(priority:.userInitiated){ () throws -> [String:String] in
                            let bytes=try Data(contentsOf:url,options:.mappedIfSafe)
                            let hash=Data(SHA256.hash(data:bytes)).base64EncodedString()
                            if known.contains(hash){return ["duplicate":"true"]}
                            var data=["name":url.deletingPathExtension().lastPathComponent,"hash":hash]
                            switch old ? "pdf":url.pathExtension.lowercased(){
                            case "pdf":
                                guard let pdf=PDFDocument(url:url), !pdf.isLocked,pdf.pageCount>0 else {throw NSError(domain:"PDF",code:1,userInfo:[NSLocalizedDescriptionKey:"文件损坏或 PDF 已加密"])}
                                var pages=[String](), recognized=0
                                for i in 0..<pdf.pageCount {
                                    pages.append(autoreleasepool {
                                        guard let page=pdf.page(at:i) else{return ""}
                                        let text=(page.string ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
                                        if !text.isEmpty || !ocr {return text}
                                        let thumb=page.thumbnail(of:NSMakeSize(1600,2100),for:.cropBox)
                                        guard let cg=thumb.cgImage(forProposedRect:nil,context:nil,hints:nil) else{return ""}
                                        let req=VNRecognizeTextRequest()
                                        req.recognitionLanguages=["zh-Hans","en-US"]
                                        req.recognitionLevel = .accurate
                                        try? VNImageRequestHandler(cgImage:cg).perform([req])
                                        let lines=(req.results ?? []).compactMap{$0.topCandidates(1).first?.string}
                                        if !lines.isEmpty {recognized+=1}
                                        return lines.joined(separator:"\n")
                                    })
                                }
                                let id=old ? url.lastPathComponent:UUID().uuidString
                                if !old {try FileManager.default.copyItem(at:url,to:folder.appendingPathComponent(id))}
                                data["pdf"]=id
                                data["pageTexts"]=String(decoding:try JSONEncoder().encode(pages),as:UTF8.self)
                                data["recognized"]=String(recognized)
                            case "docx":data["word"]=bytes.base64EncodedString()
                            case "doc":break
                            default:data["text"]=try String(contentsOf:url,encoding:.utf8)
                            }
                            return data
                        }.value
                        if url.pathExtension.lowercased()=="doc" && result["duplicate"]==nil {
                            result["text"]=try NSAttributedString(url:url,options:[.documentType:NSAttributedString.DocumentType(rawValue:"NSDocFormat")],documentAttributes:nil).string
                        }
                        replyHandler(result,nil)
                    }catch{replyHandler(nil,error.localizedDescription)}
                }
            case "chooseImages":
                let picker = NSOpenPanel()
                picker.prompt = "插入图片"
                picker.allowsMultipleSelection = true
                picker.allowedContentTypes = [.png, .jpeg, .heic, .heif, .webP, .tiff, .gif, .bmp]
                guard picker.runModal() == .OK else { replyHandler([],nil); return }
                let urls = picker.urls
                let options: [CFString:Any] = [
                    kCGImageSourceCreateThumbnailFromImageAlways:true,
                    kCGImageSourceCreateThumbnailWithTransform:true,
                    kCGImageSourceThumbnailMaxPixelSize:2048
                ]
                var pictures = [[String:String]]()
                for url in urls {
                    let encoded: String? = autoreleasepool {
                        guard let source = CGImageSourceCreateWithURL(url as CFURL,nil),
                              let image = CGImageSourceCreateThumbnailAtIndex(source,0,options as CFDictionary)
                        else { return nil }
                        return NSBitmapImageRep(cgImage:image).representation(using:.png,properties:[:])?.base64EncodedString()
                    }
                    guard let png = encoded else {
                        replyHandler(nil,"无法读取图片「"+url.lastPathComponent+"」，未插入本批图片"); return
                    }
                    pictures.append(["name":url.deletingPathExtension().lastPathComponent,"png":png])
                }
                replyHandler(pictures,nil)
            case "savePNG":
                guard let data=Data(base64Encoded:p["png"] ?? ""),NSImage(data:data) != nil else {
                    replyHandler(nil,"图片无效");return
                }
                guard let url=destination(p["title"] ?? "插图",ext:"png") else {replyHandler(nil,nil);return}
                try data.write(to:url,options:.atomic)
                replyHandler(url.lastPathComponent,nil)
            case "generateImage":
                guard let address=p["url"],let url=URL(string:address),url.user==nil,url.password==nil,
                      url.scheme=="https" || (url.scheme=="http" && ["127.0.0.1","localhost"].contains(url.host ?? "")) else {
                    replyHandler(nil,"请填写 HTTPS 或本机图片接口");return
                }
                var req=URLRequest(url:url,timeoutInterval:240)
                req.httpMethod="POST"
                req.setValue("application/json",forHTTPHeaderField:"Content-Type")
                if let token=try Credentials.read(Credentials.model("image:"+address)) {
                    req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
                }
                req.httpBody=try JSONSerialization.data(withJSONObject:["model":p["model"] ?? "","prompt":p["prompt"] ?? "","n":1])
                requestTask=Task {
                    do {
                        let (data,response)=try await URLSession.shared.data(for:req)
                        let status=(response as? HTTPURLResponse)?.statusCode ?? 0
                        guard status==200 else {replyHandler(nil,"绘图接口 HTTP "+String(status)+"，请检查密钥、模型及额度");return}
                        let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any]
                        guard let rows=obj?["data"] as? [[String:Any]],let base=rows.first?["b64_json"] as? String,
                              let bytes=Data(base64Encoded:base),let bitmap=NSBitmapImageRep(data:bytes),
                              let png=bitmap.representation(using:.png,properties:[:]) else {
                            replyHandler(nil,"需要返回 data[0].b64_json 的图片生成接口");return
                        }
                        replyHandler(png.base64EncodedString(),nil)
                    }catch{replyHandler(nil,error.localizedDescription)}
                }
            case "wordTemplate":
                replyHandler(try exportData(p,ext:"docx").base64EncodedString(),nil)
            case "export":
                guard let ext=p["format"], ["pdf","docx","md","txt"].contains(ext),
                      let dest=destination(p["title"] ?? "文稿",ext:ext) else {
                    replyHandler(nil,nil);return
                }
                let data:Data
                if ext=="docx",let payload=p["word"],let word=Data(base64Encoded:payload) {data=word}
                else {data=try exportData(p,ext:ext)}
                try data.write(to:dest,options:.atomic)
                replyHandler(dest.lastPathComponent,nil)
            case "print":
                let op=printOperation(try richText(p["html"] ?? ""))
                op.runModal(for:window,delegate:nil,didRun:nil,contextInfo:nil)
                replyHandler(true,nil)
            case "visit":
                guard let link=URL(string:p["link"] ?? ""), ["https","http"].contains(link.scheme?.lowercased() ?? ""),link.host != nil else { replyHandler(nil,"链接无效");return }
                replyHandler(NSWorkspace.shared.open(link),nil)
            case "research":
                var request:URLRequest
                if p["source"]=="weread" {
                    request=URLRequest(url:URL(string:"https://i.weread.qq.com/api/agent/gateway")!)
                    request.httpMethod="POST"
                    request.setValue("application/json",forHTTPHeaderField:"Content-Type")
                    guard let token = try Credentials.read("weread") else {replyHandler(nil,"请重新连接微信读书");return}
                    request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
                    request.httpBody=p["data"]?.data(using:.utf8)
                } else {
                    let wiki=p["source"]=="wiki", q=p["query"] ?? ""
                    var url=URLComponents(string:wiki ? "https://zh.wikipedia.org/w/api.php":"https://www.bing.com/search")!
                    let params=wiki ? ["action":"query","list":"search","srsearch":q,"format":"json","srlimit":"10"] : ["q":q,"format":"rss","setlang":"zh-cn"]
                    url.queryItems=params.map{URLQueryItem(name:$0.key,value:$0.value)}
                    url.percentEncodedQuery=url.percentEncodedQuery?.replacingOccurrences(of:"+",with:"%2B")
                    guard let target=url.url else {replyHandler(nil,"关键词无效");return}
                    request=URLRequest(url:target)
                    request.setValue("WenshuMac/3.0 (personal research reader)",forHTTPHeaderField:"User-Agent")
                }
                request.timeoutInterval=25
                request.httpShouldHandleCookies=false
                let lookup = Task {
                    do {
                        let (data,response)=try await URLSession.shared.data(for:request)
                        guard let http=response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                            replyHandler(nil,"服务返回 HTTP \((response as? HTTPURLResponse)?.statusCode ?? 0)，请检查网络或授权");return
                        }
                        replyHandler(String(decoding:data,as:UTF8.self),nil)
                    }catch {replyHandler(nil,error.localizedDescription)}
                }
                if p["forAnswer"]=="yes" {requestTask=lookup}
            case "cancelAI":
                requestTask?.cancel()
                replyHandler(true,nil)
            case "page":
                guard let id=UUID(uuidString:p["id"]!),let pdf=PDFDocument(url:dir.appendingPathComponent(id.uuidString)),let page=pdf.page(at:Int(p["num"]!)!-1) else {replyHandler(nil,"页面不可用");return}
                let img=withExtendedLifetime(pdf){page.thumbnail(of:NSMakeSize(1500,1900),for:.cropBox)}
                replyHandler(NSBitmapImageRep(data:img.tiffRepresentation!)?.representation(using:.png,properties:[:])?.base64EncodedString(),nil)
            case "testDeepSeek":
                guard let address = p["url"], Credentials.deepSeekURLs.contains(address) else {
                    replyHandler(nil,"仅支持 DeepSeek 官方接口");return
                }
                let input = p["value"] ?? ""
                let token = try input.isEmpty ? Credentials.token(for: address) : input
                guard let token else { replyHandler(nil,"请填写 API Key");return }
                var req = URLRequest(url:URL(string:"https://api.deepseek.com/models")!,
                                     cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:20)
                req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
                req.httpShouldHandleCookies=false
                Task {
                    do {
                        let (data,response)=try await URLSession.shared.data(for:req)
                        let status=(response as? HTTPURLResponse)?.statusCode ?? 0
                        guard status == 200 else {
                            replyHandler(nil,status == 401 ? "DeepSeek 未接受该密钥，请检查或更换 API Key。" : "测试失败，HTTP "+String(status));return
                        }
                        let payload=try JSONSerialization.jsonObject(with:data) as? [String:Any]
                        guard let models=payload?["data"] as? [[String:Any]] else {
                            replyHandler(nil,"无法识别模型列表");return
                        }
                        replyHandler(models.compactMap{$0["id"] as? String},nil)
                    }catch{replyHandler(nil,error.localizedDescription)}
                }
            case "ai":
                guard let address = p["url"], let u = chatEndpoint(address) else {
                    replyHandler(nil,"请使用 HTTPS 或本机服务");return
                }
                var req=URLRequest(url:u,timeoutInterval:120)
                req.httpMethod="POST"
                req.setValue("application/json",forHTTPHeaderField:"Content-Type")
                if let key = try Credentials.token(for: address), !key.isEmpty {req.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")}
                req.httpBody=p["data"]!.data(using:.utf8)
                requestTask=Task {
                    do {
                        let (data,response)=try await URLSession.shared.data(for:req)
                        if let http=response as? HTTPURLResponse, http.statusCode >= 400 {
                            let reason: String
                            switch http.statusCode {
                            case 401: reason = "认证失败，请检查当前接口的 API Key"
                            case 402: reason = "服务余额不足，请检查账户余额"
                            case 404: reason = "找不到对话接口，请核对 Chat Completions 路径和模型名称"
                            case 429: reason = "请求过于频繁或额度已用完，请稍后再试"
                            default: reason = "请检查服务状态和配置"
                            }
                            replyHandler(nil,"HTTP \(http.statusCode) · \(reason)")
                            return
                        }
                        replyHandler(String(data:data,encoding:.utf8),nil)
                    } catch {replyHandler(nil,error.localizedDescription)}
                }
            default:replyHandler(nil,"未知操作")
            }
        }catch{replyHandler(nil,error.localizedDescription)}
    }
}
