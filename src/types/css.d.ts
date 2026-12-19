import "react";

/* Zmienne CSS w style={{ "--r": "40px" }} bez rzutowania typów. */
declare module "react" {
  interface CSSProperties {
    [zmienna: `--${string}`]: string | number | undefined;
  }
}
