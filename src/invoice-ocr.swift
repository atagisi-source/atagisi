import Foundation
import Vision
import ImageIO
import CoreGraphics
import PDFKit

let data = FileHandle.standardInput.readDataToEndOfFile()
var pages: [CGImage] = []
if data.starts(with: Data("%PDF".utf8)) {
    if let document = PDFDocument(data: data), document.pageCount > 0, document.pageCount <= 10 {
        var textBlocks: [[String: Any]] = []
        var allPagesHaveText = true
        for index in 0..<document.pageCount {
            let text = document.page(at: index)?.string ?? ""
            if text.trimmingCharacters(in: .whitespacesAndNewlines).count < 80 { allPagesHaveText = false; break }
            for (lineNumber, line) in text.components(separatedBy: .newlines).enumerated() where !line.trimmingCharacters(in: .whitespaces).isEmpty {
                textBlocks.append(["page": index, "text": line, "x": 0, "y": 1.0 - Double(lineNumber) * 0.006, "height": 0.005, "confidence": 1.0])
            }
        }
        if allPagesHaveText && !textBlocks.isEmpty {
            FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: ["blocks": textBlocks])); exit(0)
        }
    }
    guard let provider = CGDataProvider(data: data as CFData), let document = CGPDFDocument(provider), document.numberOfPages > 0, document.numberOfPages <= 10 else {
        FileHandle.standardError.write(Data("PDF okunamadı veya 10 sayfadan fazla.".utf8)); exit(1)
    }
    for index in 1...document.numberOfPages {
        guard let page = document.page(at: index) else { continue }
        let bounds = page.getBoxRect(.mediaBox)
        let scale = min(3.0, 3000.0 / max(bounds.width, bounds.height))
        let width = max(1, Int(bounds.width * scale)), height = max(1, Int(bounds.height * scale))
        guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { continue }
        context.setFillColor(CGColor(gray: 1, alpha: 1)); context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.concatenate(page.getDrawingTransform(.mediaBox, rect: CGRect(x: 0, y: 0, width: width, height: height), rotate: 0, preserveAspectRatio: true))
        context.drawPDFPage(page)
        if let image = context.makeImage() { pages.append(image) }
    }
} else if let source = CGImageSourceCreateWithData(data as CFData, nil) {
    let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 3000]
    if let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) { pages.append(image) }
}
guard !pages.isEmpty else { FileHandle.standardError.write(Data("Görsel okunamadı.".utf8)); exit(1) }
var output: [[String: Any]] = []
do {
    for (pageNumber, image) in pages.enumerated() {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        for observation in request.results ?? [] {
            guard let candidate = observation.topCandidates(1).first else { continue }
            let rect = observation.boundingBox
            output.append(["page": pageNumber, "text": candidate.string, "x": rect.minX, "y": rect.midY, "height": rect.height, "confidence": candidate.confidence])
        }
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: ["blocks": output]))
} catch {
    FileHandle.standardError.write(Data("Metin tanıma kullanılamadı.".utf8)); exit(1)
}
