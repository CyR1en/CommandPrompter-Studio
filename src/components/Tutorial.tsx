import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, X } from "lucide-react";
import { useRef, type RefObject } from "react";
import Practice from "./Practice";
import "../styles/tutorial.css";

type Props = {
  fromHome?: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
};

export function Tutorial({ fromHome = false, trigger, close }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content
          className="modal tutorial"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus({ preventScroll: true });
          }}
        >
          <div className="tutorial-header">
            <Dialog.Title ref={title} tabIndex={-1}>
              <BookOpen size={19} /> Guided tutorial
            </Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close tutorial">
              <X size={18} />
            </Dialog.Close>
          </div>
          <Practice fromHome={fromHome} close={close} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
