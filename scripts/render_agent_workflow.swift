// Run on macOS: swift scripts/render_agent_workflow.swift
// Offscreen PNG drawing; no browser, downloaded assets, or model-generated imagery.
import AppKit

let width = 1800, height = 1980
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

text("How the agents work together",NSRect(x:70,y:38,width:1660,height:60),size:42,bold:true,align:.left)
text("Gemini chooses bounded tool calls. Python supplies the numerical evidence.",
     NSRect(x:70,y:100,width:1660,height:40),size:25,tint:muted,align:.left)

// Draw connections first so the cards remain above their endpoints.
arrow([(850,255),(850,315)])
arrow([(600,365),(490,365)]);label("1 · inspect",495,329,100)
arrow([(490,418),(600,418)]);label("evidence",495,436,100)
arrow([(1100,380),(1270,380)]);label("unsupported",1100,334,170)
arrow([(850,465),(850,535)])
label("2 · structured plan",680,478,340)
arrow([(850,650),(850,710)])
label("3 · user selects Run analysis",620,662,460)
arrow([(700,830),(700,862),(320,862),(320,910)])
label("Duration / Monza example",100,865,440)
arrow([(980,830),(980,910)])
label("Other eligible pit-timing cases",770,860,430)
arrow([(1200,970),(1310,970)]);label("tool calls",1202,927,106)
arrow([(1310,1055),(1200,1055)]);label("evidence",1202,1078,106)
arrow([(320,1060),(320,1165),(630,1165)])
arrow([(980,1080),(980,1110)])
arrow([(1520,1080),(1520,1170)],dashed:true)
label("Specialist / tool failure",1330,1112,380)
arrow([(1310,1240),(1160,1240),(1160,1205),(1110,1205)],dashed:true)
arrow([(850,1255),(850,1310)])
arrow([(850,1410),(850,1470)])
arrow([(1110,1545),(1310,1545)],dashed:true);label("AI unavailable",1105,1498,200)
arrow([(850,1620),(850,1750)])
arrow([(1500,1620),(1500,1815),(1110,1815)],dashed:true)

box(600,165,500,90,"User question","Selected race, driver pair and stop",blue,0xEAF2FD)
box(600,315,500,150,"Planner · Gemini","interpret()\nInspects evidence, then selects a search",purple,0xF1ECFB)
box(65,315,425,150,"Data inspection · Python","inspect_available_data()\nCoverage, checkpoints and allowed tools",green,0xE9F5EF)
box(1270,315,465,150,"Unsupported objective","Return a reason; disable Run analysis\nNo numerical search is performed",amber,0xFFF4E5)
box(600,535,500,115,"User reviews the plan","Tool, arguments, assumptions and limits",blue,0xEAF2FD)
box(600,710,500,120,"Coordinator · Python","run_analysis()\nRevalidates the objective and data",green,0xE9F5EF)
box(65,910,510,150,"Existing numerical model","Duration: recorded timestamps\nMonza timing: checked reference model",green,0xE9F5EF)
box(720,910,480,170,"Modeling specialist · Gemini","modeling_specialist()\nCalls fit → backtest → select\nReturns a validated pace model",purple,0xF1ECFB)
box(1310,910,425,170,"Pace tools · Python","fit_pace_regressions()\nbacktest_pace_models()\nselect_pace_model()",green,0xE9F5EF)
box(600,1110,510,145,"Minimum-change search · Python","search_pit_duration / search_pit_timing\nFinds the smallest successful change",green,0xE9F5EF)
box(1310,1170,425,140,"Modeling fallback · Python","Use the checked simple pace model\nLabel the specialist as unavailable",amber,0xFFF4E5)
box(600,1310,510,100,"Sensitivity · Python","robustness(): 400 seeded scenarios",green,0xE9F5EF)
box(600,1470,510,150,"Independent critic · Gemini","challenge()\nReviews result, sensitivity and diagnostics\nReturns an assessment and threat labels",purple,0xF1ECFB)
box(1310,1470,425,150,"Critic fallback · Python","Standard limitations checklist\nAI review labeled unavailable",amber,0xFFF4E5)
box(600,1750,510,130,"Results in the browser","Minimum change, charts, caveats and export\nProgress arrives as streamed tool events",blue,0xEAF2FD)

text("Purple: Gemini agents     Green: predefined Python tools     Blue: user / interface     Dashed: fallback",
     NSRect(x:70,y:1910,width:1660,height:40),size:23,tint:muted)

let output = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "docs/agent-workflow.png"
try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:output))
print("Wrote \(output) (\(width) × \(height))")
