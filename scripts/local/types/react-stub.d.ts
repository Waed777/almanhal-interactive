// LOCAL TYPE-CHECK ONLY: minimal React typings (the real @types/react is installed on Netlify).
declare module 'react' {
  export type ReactNode = string | number | boolean | null | undefined | ReactElement | Iterable<ReactNode>;
  export interface ReactElement { type: unknown; props: unknown; key: string | null }
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: never[]) => unknown>(cb: T, deps: readonly unknown[]): T;
  export function useRef<T>(initial: T): { current: T };
  export function useRef<T>(initial: T | null): { current: T | null };
  export function useId(): string;
  export interface Context<T> { Provider: (props: { value: T; children?: ReactNode }) => ReactElement | null }
  export function createContext<T>(v: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;
  export const StrictMode: (props: { children?: ReactNode }) => ReactElement | null;
  export class Component<P = object, S = object> {
    props: P; state: S; constructor(props: P); setState(s: Partial<S>): void; render(): ReactNode;
  }
  export interface SyntheticEvent<T = Element> { preventDefault(): void; target: EventTarget & T; currentTarget: T; defaultPrevented: boolean }
  export type FormEvent<T = Element> = SyntheticEvent<T>;
  export interface MouseEvent<T = Element> extends SyntheticEvent<T> { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }
  export interface ButtonHTMLAttributes<T> {
    type?: 'button' | 'submit' | 'reset'; disabled?: boolean; className?: string; onClick?: (e: MouseEvent<T>) => void;
    children?: ReactNode; 'aria-label'?: string; 'aria-pressed'?: boolean; title?: string; id?: string;
  }
}
declare module 'react/jsx-runtime' {
  export namespace JSX {
    type Element = import('react').ReactElement;
    type AnyTarget = HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement;
    type Props = {
      children?: import('react').ReactNode;
      onChange?: (e: import('react').SyntheticEvent<AnyTarget> & { target: AnyTarget }) => void;
      onClick?(e: import('react').MouseEvent<HTMLElement>): void;
      onSubmit?: (e: import('react').FormEvent<HTMLFormElement>) => void;
      onBlur?: (e: import('react').SyntheticEvent<AnyTarget>) => void;
      onError?: (e: import('react').SyntheticEvent<HTMLImageElement>) => void;
      ref?: { current: unknown };
      [k: string]: unknown;
    };
    interface IntrinsicElements { [k: string]: Props }
    interface IntrinsicAttributes { key?: string | number | null }
    interface ElementChildrenAttribute { children: object }
  }
  export const jsx: unknown; export const jsxs: unknown; export const Fragment: unknown;
}
declare module 'react-dom/client' {
  export function createRoot(el: Element): { render(node: import('react').ReactNode): void };
}
