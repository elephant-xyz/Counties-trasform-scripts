// OCR a scanned PDF with macOS's built-in Vision framework (no installed packages).
// Renders each page at the given DPI via PDFKit, runs VNRecognizeTextRequest (accurate), prints NDJSON:
// {"page":n,"text":"...","x":..,"y":..,"w":..,"h":..,"conf":..} with coordinates normalised 0-1, origin top-left.
// Usage: ocr-pdf <file.pdf> [dpi=300]
import Foundation
import PDFKit
import Vision
import CoreGraphics

let args = CommandLine.arguments
guard args.count >= 2, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else { FileHandle.standardError.write("cannot open\n".data(using: .utf8)!); exit(1) }
let dpi = args.count >= 3 ? Double(args[2]) ?? 300 : 300
for i in 0..<doc.pageCount {
  autoreleasepool {
    guard let page = doc.page(at: i) else { return }
    let box = page.bounds(for: .mediaBox)
    let scale = dpi / 72.0
    let w = Int(box.width * scale), h = Int(box.height * scale)
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return }
    ctx.setFillColor(gray: 1, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.scaleBy(x: scale, y: scale)
    ctx.translateBy(x: -box.origin.x, y: -box.origin.y)
    page.draw(with: .mediaBox, to: ctx)
    guard let img = ctx.makeImage() else { return }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    let handler = VNImageRequestHandler(cgImage: img, options: [:])
    try? handler.perform([req])
    for obs in (req.results ?? []) {
      guard let c = obs.topCandidates(1).first else { continue }
      let b = obs.boundingBox
      let o: [String: Any] = ["page": i + 1, "text": c.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "conf": c.confidence]
      if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) { print(s) }
    }
  }
}
