import { type Contact, displayContact, hasRoute } from "@/lib/contacts.mts";
import { sourceKey } from "@/lib/evidence.mts";

type Props = {
  info?: Contact & { contactSearch?: string };
  event?: { kind: string; detail: string };
};

export function ContactDetails({ info, event }: Props) {
  const contact = displayContact(info, event);
  const {
    person,
    role,
    email,
    phone,
    contactSource,
    contactPage,
    verified,
    rejected,
  } = contact;
  return (
    <section className="contact-details">
      <strong>
        {verified
          ? "Verified by your team"
          : rejected
            ? "Contact rejected"
            : hasRoute(contact)
              ? "Public business contact · Review required"
              : "Contact needed"}
      </strong>
      {(person || role) && (
        <span>{[person, role].filter(Boolean).join(" · ")}</span>
      )}
      {email && <span>{email}</span>}
      {!rejected && !!info?.contactCandidates?.length && <details>
        <summary>Ranked public candidates ({info.contactCandidates.length})</summary>
        {info.contactCandidates.map((c,index)=><p key={index}>
          {c.person} {c.role} {c.email||c.phone||"Contact page"} · {c.supported?"Name and role quoted together":"Identity needs review"}
          {c.email && " · "+(c.aligned?"Source domain matches":"Domain association unconfirmed")+" · "+c.mx+" · Mailbox ownership unconfirmed"}
          {sourceKey(c.contactSource)&&<a href={c.contactSource} target="_blank" rel="noreferrer"> Review source</a>}
        </p>)}
      </details>}
      {phone && <span>{phone}</span>}
      {contactPage && sourceKey(contactPage) && (
        <a href={contactPage} target="_blank" rel="noreferrer">
          Open contact page ↗
        </a>
      )}
      {contactSource &&
        contactSource !== contactPage &&
        sourceKey(contactSource) && (
          <a href={contactSource} target="_blank" rel="noreferrer">
            Check contact source ↗
          </a>
        )}
      {!hasRoute(contact) && (
        <span>
          {rejected
            ? "Check the activity history before adding a replacement."
            : info?.contactSearch === "unavailable"
              ? "Contact search was unavailable. Retry from Contacts."
              : "No public business channel saved. Use Find contact in Contacts or add a verified channel."}
        </span>
      )}
      {contact.detail && (
        <details>
          <summary>Verification details</summary>
          {contact.detail}
        </details>
      )}
      {contact.contactEvidence && (
        <details>
          <summary>Contact evidence</summary>
          {contact.contactEvidence}
        </details>
      )}
    </section>
  );
}
