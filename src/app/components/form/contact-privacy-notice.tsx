import type { PrivacyNoticeLabels } from "@/data/contact/contact-form-labels";

type ContactPrivacyNoticeProps = {
   privacyNotice: PrivacyNoticeLabels;
};

/**
 * Mention d'information RGPD (article 13) affichée sous le formulaire :
 * une phrase toujours visible, puis le détail dans un bloc dépliable.
 */
export default function ContactPrivacyNotice({
   privacyNotice,
}: ContactPrivacyNoticeProps) {
   return (
      <div className="mt-8">
         <p>{privacyNotice.summary}</p>
         <details className="mt-2">
            <summary className="cursor-pointer underline">
               {privacyNotice.detailsToggle}
            </summary>
            <dl className="mt-3">
               {privacyNotice.sections.map((section) => (
                  <div key={section.title} className="mt-3">
                     <dt className="font-semibold">{section.title}</dt>
                     <dd>{section.text}</dd>
                  </div>
               ))}
            </dl>
            <p className="mt-3">
               {privacyNotice.cnilInformation}{" "}
               <a
                  href={privacyNotice.cnilUrl}
                  className="underline text-primary"
               >
                  {privacyNotice.cnilLinkLabel}
               </a>
               .
            </p>
         </details>
      </div>
   );
}
