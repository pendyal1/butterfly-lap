// Run on macOS: swift scripts/render_architecture.swift
// Offscreen PNG drawing; no browser, downloaded assets, or model-generated imagery.
import AppKit

let width = 1800, height = 1740
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
let context = NSGraphicsContext(bitmapImageRep: bitmap)!
context.cgContext.translateBy(x: 0, y: CGFloat(height))
context.cgContext.scaleBy(x: 1, y: -1)
NSGraphicsContext.current = NSGraphicsContext(cgContext: context.cgContext, flipped: true)

func color(_ hex: Int) -> NSColor {
    NSColor(red: CGFloat((hex >> 16) & 255)/255, green: CGFloat((hex >> 8) & 255)/255,
            blue: CGFloat(hex & 255)/255, alpha: 1)
}
let ink = color(0x172033), muted = color(0x536176), line = color(0x748195)
let purple = color(0x7354C6), green = color(0x21735B), blue = color(0x2563A3), amber = color(0xA36A22)
color(0xF8FAFD).setFill(); NSBezierPath(rect: NSRect(x: 0,y: 0,width: width,height: height)).fill()

func text(_ value: String, _ rect: NSRect, size: CGFloat = 24, bold: Bool = false,
          tint: NSColor = ink, align: NSTextAlignment = .center) {
    let paragraph = NSMutableParagraphStyle(); paragraph.alignment = align
    paragraph.lineSpacing = 2
    (value as NSString).draw(in: rect, withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: bold ? .semibold : .regular),
        .foregroundColor: tint, .paragraphStyle: paragraph])
}
func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ title: String,
         _ body: String, _ tint: NSColor, _ fill: Int) {
    let rect = NSRect(x:x,y:y,width:w,height:h)
    color(fill).setFill(); tint.withAlphaComponent(0.55).setStroke()
    let path = NSBezierPath(roundedRect:rect,xRadius:18,yRadius:18); path.lineWidth=2;path.fill();path.stroke()
    text(title,NSRect(x:x+18,y:y+16,width:w-36,height:36),size:28,bold:true,tint:tint)
    text(body,NSRect(x:x+18,y:y+61,width:w-36,height:h-65),size:21)
}
func arrow(_ points: [(CGFloat, CGFloat)], dashed: Bool = false, tint: NSColor = line) {
    let path=NSBezierPath();path.move(to:NSPoint(x:points[0].0,y:points[0].1))
    for p in points.dropFirst(){path.line(to:NSPoint(x:p.0,y:p.1))}
    path.lineWidth=3;path.lineJoinStyle = .round
    if dashed {path.setLineDash([8,6],count:2,phase:0)}
    tint.setStroke();path.stroke()
    let end=points.last!, prev=points[points.count-2], a=atan2(end.1-prev.1,end.0-prev.0)
    let head=NSBezierPath();head.move(to:NSPoint(x:end.0,y:end.1))
    head.line(to:NSPoint(x:end.0-15*cos(a-0.45),y:end.1-15*sin(a-0.45)))
    head.line(to:NSPoint(x:end.0-15*cos(a+0.45),y:end.1-15*sin(a+0.45)))
    head.close();tint.setFill();head.fill()
}
func label(_ value: String, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat) {
    color(0xF8FAFD).setFill(); NSBezierPath(rect:NSRect(x:x,y:y,width:w,height:30)).fill()
    text(value,NSRect(x:x,y:y,width:w,height:30),size:20,tint:muted)
}

text("How data moves through What if?",NSRect(x:70,y:38,width:1660,height:60),size:42,bold:true,align:.left)
text("External sources, Cloud Run processing, instance caches and the browser.",
     NSRect(x:70,y:100,width:1660,height:40),size:25,tint:muted,align:.left)

func group(_ y: CGFloat, _ h: CGFloat, _ title: String) {
    color(0xFBFCFE).setFill();color(0xD7DFEA).setStroke()
    let path=NSBezierPath(roundedRect:NSRect(x:50,y:y,width:1700,height:h),xRadius:24,yRadius:24)
    path.lineWidth=2;path.fill();path.stroke()
    text(title,NSRect(x:85,y:y+20,width:1625,height:38),size:27,bold:true,tint:muted,align:.left)
}
group(475,630,"Google Cloud Run · Python backend")
group(1165,470,"Browser · JavaScript, charts and recorded 3D replay")

// Source reads. Provider ordering is explicit in the cards.
arrow([(250,355),(250,565)])
label("calendar data",125,415,250)
arrow([(660,355),(660,430),(760,430),(760,565)])
arrow([(1070,355),(1070,430),(990,430),(990,565)],dashed:true)
arrow([(1515,355),(1515,390),(1100,390),(1100,565)],dashed:true)
arrow([(1580,355),(1580,565)])
label("recorded positions",1445,425,270)

// Backend tools, caches and agent workflow.
arrow([(880,705),(880,795)])
label("normalized race data",675,734,410)
arrow([(610,635),(540,635),(540,875),(480,875)])
arrow([(480,935),(565,935),(565,680),(610,680)])
label("read / write",400,761,200)
arrow([(1150,860),(1280,860)])
arrow([(1280,915),(1150,915)])
label("read / write",1155,970,210)

// Three independent browser-facing API paths.
arrow([(100,635),(70,635),(70,1280),(610,1280)])
label("calendar JSON",150,1120,300)
arrow([(1580,705),(1715,705),(1715,1280),(1150,1280)])
label("replay JSON",1300,1120,300)
arrow([(830,955),(830,1240)])
arrow([(970,1240),(970,955)])
label("SSE + JSON",660,1120,240)
label("requests",965,1120,170)

// Browser state and export stay on the client.
arrow([(780,1390),(780,1430),(290,1430),(290,1480)])
arrow([(480,1545),(1280,1545)])
label("download",735,1505,290)

box(70,205,360,150,"Jolpica","Race calendar and event metadata",muted,0xEFF2F7)
box(480,205,360,150,"FastF1","Primary source for timing,\ntyres and weather",muted,0xEFF2F7)
box(890,205,360,150,"OpenF1","Fallback for 2023 onward",muted,0xEFF2F7)
box(1300,205,430,150,"F1Archive","Fallback timing data\nRecorded positions and running order",muted,0xEFF2F7)

box(100,565,380,140,"Calendar loader","Load completed races\nReturn season and Grand Prix choices",green,0xE9F5EF)
box(610,565,540,140,"Data loader and normalizer","Try FastF1 → OpenF1 → F1Archive\nNormalize timing, tyres and source evidence",green,0xE9F5EF)
box(1280,565,410,140,"Replay loader","Load recorded car coordinates\nand running-order updates",green,0xE9F5EF)
box(100,795,380,210,"Instance disk cache","Raw provider files\nNormalized session JSON\nEphemeral cache under /tmp",muted,0xEFF2F7)
box(610,795,540,160,"Analysis and agents","Validated Python calculations\nGemini planner, specialist and critic\nStreamed tool progress and results",purple,0xF1ECFB)
box(1280,795,410,160,"In-memory caches","Sessions, pair contexts and models\nQuestion plans and analysis results\nReset when the instance stops",muted,0xEFF2F7)

box(610,1240,540,150,"UI and replay viewer","Race selection, question review and results\nSliders, sensitivity charts and recorded replay",blue,0xEAF2FD)
box(100,1480,380,130,"Client state","Current selection, assumptions,\nresults and explored change",blue,0xEAF2FD)
box(1280,1480,410,130,"Downloaded analysis","what-if-analysis.json\nSources, assumptions and calculations",blue,0xEAF2FD)

text("Green: Python loaders     Purple: agent workflow     Blue: browser     Gray: sources / cache     Dashed: fallback source",
     NSRect(x:70,y:1680,width:1660,height:38),size:22,tint:muted)
let output = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "docs/architecture.png"
try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:output))
print("Wrote \(output) (\(width) × \(height))")
