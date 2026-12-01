/**
 * Server-side notification writes (Firebase Admin SDK).
 *
 * Best-effort semantics: a failed notification write must never fail the
 * order/return it belongs to — every error is logged and swallowed.
 */

import { FieldValue, type Firestore } from "firebase-admin/firestore"
import type { NotificationDoc } from "./notifications"

/** Write notifications (best effort, never throws). */
export async function writeNotifications(
  db: Firestore,
  docs: NotificationDoc[],
): Promise<void> {
  if (docs.length === 0) return
  await Promise.all(
    docs.map((doc) =>
      db
        .collection("notifications")
        .add({ ...doc, createdAt: FieldValue.serverTimestamp() })
        .catch((error) => {
          console.error("[notifications] Failed to write:", error)
        }),
    ),
  )
}
