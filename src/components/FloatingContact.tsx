import { MessageCircle } from 'lucide-react';

/** Floating "Help" button (bottom right). Tapping it opens a WhatsApp chat with the site. */
export default function FloatingContact({ link }: { link: string }) {
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Help: chat with us on WhatsApp"
      className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-[#25D366] py-3 pl-4 pr-5 font-semibold text-white shadow-lg shadow-black/40 transition hover:scale-105 hover:bg-[#1ebe5b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white print:hidden"
    >
      <MessageCircle className="h-5 w-5" aria-hidden="true" />
      Help
    </a>
  );
}
