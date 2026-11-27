import {
  isCompositeProvider,
  ProviderParseError,
  type CompositeShapeProvider,
} from "./ShapeProvider.js";
import type { Element } from "../model/node/index.js";
import type { Document } from "../model/document/Document.js";
import type { Vid } from "../model/store/hiveState.js";
import type { SvgReadValidator } from "../io/SvgReader.js";
import type { ShapeProvider } from "./ShapeProvider.js";

export class ShapeRegistry {
  private readonly providers = new Map<string, ShapeProvider>();

  public constructor(providers: readonly ShapeProvider[] = []) {
    for (const provider of providers) {
      this.register(provider);
    }
  }

  public register(provider: ShapeProvider): void {
    if (this.providers.has(provider.kind)) {
      throw new ProviderParseError(
        `error: duplicate shape provider: ${provider.kind}`,
      );
    }
    this.providers.set(provider.kind, provider);
  }

  public provider(kind: string): ShapeProvider | undefined {
    return this.providers.get(kind);
  }

  public kinds(): readonly string[] {
    return [...this.providers.keys()];
  }

  public allProviders(): readonly ShapeProvider[] {
    return [...this.providers.values()];
  }

  public validators(): readonly SvgReadValidator[] {
    return this.allProviders().filter(
      (provider): provider is ShapeProvider & SvgReadValidator =>
        provider.validate !== undefined,
    );
  }

  public ownsRequiredChild(document: Document, child: Vid): boolean {
    return this.allProviders().some((provider) =>
      provider.ownsRequiredChild?.(document, child) ?? false,
    );
  }

  public providerFor(
    node: Element,
  ): (ShapeProvider & CompositeShapeProvider) | undefined {
    for (const provider of this.providers.values()) {
      if (isCompositeProvider(provider) && provider.matches(node)) {
        return provider;
      }
    }
    return undefined;
  }
}

