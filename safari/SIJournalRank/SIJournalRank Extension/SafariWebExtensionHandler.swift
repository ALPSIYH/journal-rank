//
//  SafariWebExtensionHandler.swift
//  SIJournalRank Extension
//
//  Created for the SI Journal Rank project.
//

import SafariServices

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        // The web extension does not use native messaging.
        context.completeRequest(returningItems: [], completionHandler: nil)
    }
}
