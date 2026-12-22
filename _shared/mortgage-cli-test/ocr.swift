// Test tooling, not product code. OCR the first N pages of a PDF on this Mac with Apple Vision
// (VNRecognizeTextRequest, accurate) and print, per page, the box items the county-scripts
// mortgage package's `orderPage` reads: [text, left, top, height, width, confidence], fractions of
// the page with a top-left origin (Vision's boxes are bottom-left, so top = 1 - y - height).
// Nothing leaves the machine.
//
//   swift ocr.swift document.pdf 4 > items.json     # [[item, ...], ...] one array per page
import Foundation
import PDFKit
import Vision

let args = CommandLine.arguments
guard args.count >= 2, let pdf = PDFDocument(url: URL(fileURLWithPath: args[1])), !pdf.isLocked else {
  FileHandle.standardError.write("usage: swift ocr.swift <file.pdf> [pages]\n".data(using: .utf8)!)
  exit(2)
}
let limit = args.count > 2 ? Int(args[2]) ?? 4 : 4
var pages: [[[Any]]] = []
for index in 0..<min(limit, pdf.pageCount) {
  guard let page = pdf.page(at: index) else { pages.append([]); continue }
  // Render at about 200 dpi on the page's long side (US Letter: 1700 x 2200).
  let box = page.bounds(for: .mediaBox)
  let scale = 2200 / max(box.width, box.height)
  let size = CGSize(width: box.width * scale, height: box.height * scale)
  guard let image = page.thumbnail(of: size, for: .mediaBox)
    .cgImage(forProposedRect: nil, context: nil, hints: nil) else { pages.append([]); continue }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  try VNImageRequestHandler(cgImage: image).perform([request])
  var items: [[Any]] = []
  for observation in request.results ?? [] {
    guard let best = observation.topCandidates(1).first else { continue }
    let b = observation.boundingBox
    items.append([best.string, Double(b.minX), Double(1 - b.minY - b.height), Double(b.height),
                  Double(b.width), Double(best.confidence)])
  }
  pages.append(items)
}
let data = try JSONSerialization.data(withJSONObject: pages)
FileHandle.standardOutput.write(data)
