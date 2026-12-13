import {
  useRef,
  useState,
  type InputHTMLAttributes,
  type MouseEvent,
} from 'react';
import {Eye, EyeOff} from 'lucide-react';

interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

export function PasswordInput({
  className = '',
  wrapperClassName = '',
  disabled,
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleToggle = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const inputEl = inputRef.current;
    const selStart = inputEl?.selectionStart ?? null;
    const selEnd = inputEl?.selectionEnd ?? null;

    setVisible((prev) => !prev);

    if (inputEl && !disabled) {
      requestAnimationFrame(() => {
        inputEl.focus({preventScroll: true});
        if (selStart !== null && selEnd !== null) {
          try {
            inputEl.setSelectionRange(selStart, selEnd);
          } catch {
            // ignore if selection unsupported
          }
        }
      });
    }
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        ref={inputRef}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={`${className} pr-10`}
        {...rest}
      />
      <button
        type="button"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleToggle}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-soft-grey transition-colors hover:text-gold focus:text-gold focus:outline-none disabled:opacity-50 cursor-pointer"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
