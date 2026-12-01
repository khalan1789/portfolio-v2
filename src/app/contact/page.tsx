import { Metadata } from "next";
import ContactContent from "./content";

export const metadata: Metadata = {
   title: "Contact",
   description:
      "Contactez Benjamin Ducau, développeur orienté produit, pour un poste ou une mission en développement.",
};

export default function Contact() {
   return (
      <main className="px-2 mdPlus:pl-5 mdPlus:pr-5 lg:mx-auto">
         <ContactContent />
      </main>
   );
}
