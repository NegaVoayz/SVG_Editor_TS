import { PluginHost } from "../plugin/PluginHost.js";
import { basicPlugin } from "../plugins/basic/index.js";
import { boxLabelPlugin } from "../plugins/box-label/index.js";
import { boxPlugin } from "../plugins/box/index.js";
import { dirPlugin } from "../plugins/dir/index.js";
import { statsPlugin } from "../plugins/stats/index.js";
import { treeStarPlugin } from "../plugins/tree-star/index.js";

export function createDefaultPluginHost(): PluginHost {
  const host = new PluginHost();
  host.install(basicPlugin);
  host.install(boxPlugin);
  host.install(boxLabelPlugin);
  host.install(statsPlugin);
  host.install(dirPlugin);
  host.install(treeStarPlugin);
  return host;
}
