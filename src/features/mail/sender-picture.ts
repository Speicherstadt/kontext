/**
 * Das Bild des Absenders in der geöffneten Mail. Anders als die Liste kennt sie die Antwortadresse:
 * Steht über der Mail eine Warnung (message-details.tsx), bleibt das Logo der Firma weg.
 */
import type { EmailDetail } from "@/jmap/types";
import { mailSenderKey, type Picture } from "@/lib/photo";
import type { EmailAddress } from "@/model/jmap";
import { usePictureOf } from "../photos/queries";
import { useSenderWarnings } from "./message-details";

export const useSenderPicture = (email: EmailDetail, person?: EmailAddress): Picture => {
  const { photo, logo } = usePictureOf()(mailSenderKey(person, email.authenticationResults));
  const warned = useSenderWarnings(email).length > 0;
  return warned ? { photo } : { photo, logo };
};
