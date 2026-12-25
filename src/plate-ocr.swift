import Foundation
import Vision
import ImageIO

let data = FileHandle.standardInput.readDataToEndOfFile()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
do {
    try VNImageRequestHandler(data: data, options: [:]).perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let result = try JSONSerialization.data(withJSONObject: ["lines": lines])
    FileHandle.standardOutput.write(result)
} catch {
    FileHandle.standardError.write(Data("Image recognition failed".utf8))
    exit(1)
}
