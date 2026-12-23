import Vision
import AppKit
for p in CommandLine.arguments.dropFirst() {
  guard let i = NSImage(contentsOfFile: p), let c = i.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.usesLanguageCorrection = false
  try? VNImageRequestHandler(cgImage: c).perform([r])
  for o in r.results ?? [] { let b = o.boundingBox; print("\(p)\t\(String(format: "%.4f\t%.4f\t%.4f", 1 - b.maxY, b.minX, b.maxX))\t\(o.confidence)\t\(o.topCandidates(1)[0].string)") }
}
