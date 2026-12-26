import { generateKeyPairSync, randomBytes } from "node:crypto";
import type { CustomFetch } from "gateio-api";
import type { Order, Auth } from "./adapters.js";
import type { Exchange } from "./venues.js";

export function disposable(exchange: Exchange): Auth {
  const secret =
    exchange === "hyperliquid"
      ? "0x" + randomBytes(32).toString("hex")
      : exchange === "coinbase"
        ? generateKeyPairSync("ec", { namedCurve: "prime256v1" })
            .privateKey.export({ format: "pem", type: "pkcs8" })
            .toString()
        : randomBytes(32).toString("base64");
  return {
    secret,
    key: randomBytes(16).toString("hex"),
    passphrase: randomBytes(16).toString("hex"),
    account: "1",
  };
}

// Check the final serialized request. Never include a request or credential in an error.
function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("SDK request mismatch");
}
const routes: Record<Exchange, string> = {
  gateio: "/api/v4/spot/orders",
  kucoin: "/api/v1/hf/orders",
  coinbase: "/api/v3/brokerage/orders",
  hyperliquid: "/exchange",
  kraken: "/0/private/AddOrder",
  htx: "/v1/order/orders/place",
  binance: "/api/v3/order",
  bybit: "/v5/order/create",
  okx: "/api/v5/trade/order",
  bitget: "/api/v2/spot/trade/place-order",
};
export function mockOrder(order: Order) {
  let count = 0,
    referral = false;
  const { exchange, symbol, price, qty, side } = order;
  let attribution = "";
  const transport: CustomFetch = async (url, { method, headers, body }) => {
    check(method === "POST");
    const h = new Headers(headers);
    const { searchParams: query, pathname } = new URL(url);
    const b = body?.startsWith("{")
      ? JSON.parse(body)
      : Object.fromEntries(body ? new URLSearchParams(body) : query);
    function fields(pair: string, direction: string, p: string, size: string) {
      check(
        pair === symbol &&
          direction.toLowerCase() === side &&
          String(p) === price &&
          String(size) === qty,
      );
    }
    function signed(header: string) {
      check((h.get(header)?.length ?? 0) >= 32);
    }
    function accept(marker: string, response: unknown) {
      check(pathname === routes[exchange]);
      count++;
      attribution = marker;
      return Response.json(response);
    }
    switch (exchange) {
      case "gateio":
        check(b.type === "limit" && b.account === "spot");
        fields(b.currency_pair, b.side, b.price, b.amount);
        signed("SIGN");
        check(h.get("X-Gate-Channel-Id") === "gateapinode");
        return accept("X-Gate-Channel-Id", { id: "1" });
      case "kucoin":
        check(b.type === "limit");
        fields(b.symbol, b.side, b.price, b.size);
        signed("KC-API-SIGN");
        signed("KC-API-PARTNER-SIGN");
        check(h.get("KC-API-PARTNER") === "NODESDK");
        return accept("KC-API-PARTNER", {
          code: "200000",
          data: { orderId: "1" },
        });
      case "coinbase": {
        const limit = b.order_configuration.limit_limit_gtc;
        fields(b.product_id, b.side, limit.limit_price, limit.base_size);
        check(
          /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(h.get("Authorization") ?? ""),
        );
        check(
          b.client_order_id.startsWith("cbnode") &&
            h.get("User-Agent")?.startsWith("cbnode/"),
        );
        return accept("cbnode", {
          success: true,
          success_response: { order_id: "1" },
        });
      }
      case "hyperliquid": {
        const universe = [
          { name: "BTC", szDecimals: 5 },
          { name: "ETH", szDecimals: 4 },
        ];
        switch (b.type) {
          case "allPerpMetas":
            return Response.json([{ universe }]);
          case "spotMeta":
            return Response.json({ tokens: [], universe: [] });
          case "perpDexs":
            return Response.json([null]);
          case "userRole":
            return Response.json({ role: "user" });
          case "maxBuilderFee":
            return Response.json(100);
        }
        check(b.signature?.r && b.signature.s && b.signature.v);
        if (b.action.type === "setReferrer") {
          referral = b.action.code === "SIEBLY";
          return Response.json({ status: "ok", response: { type: "default" } });
        }
        check(
          b.action.type === "order" &&
            b.action.builder?.f === 100 &&
            b.action.builder.b === "0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2",
        );
        const [item] = b.action.orders;
        check(
          item.t.limit.tif === "Gtc" &&
            universe[item.a]?.name === symbol &&
            item.b === (side === "buy") &&
            item.p === price &&
            item.s === qty,
        );
        return accept("SIEBLY + builder", {
          status: "ok",
          response: {
            type: "order",
            data: { statuses: [{ resting: { oid: 1 } }] },
          },
        });
      }
      case "kraken":
        check(b.ordertype === "limit");
        fields(b.pair, b.type, b.price, b.volume);
        signed("API-Sign");
        check(b.broker === "AA56 N84G TOOP ELJQ");
        return accept("broker", { error: [], result: { txid: ["1"] } });
      case "htx":
        check(b.type === side + "-limit");
        fields(b.symbol, b.type.split("-")[0], b.price, b.amount);
        check(query.get("Signature") && b.channel_code === "AA8568bd0c");
        return accept("channel_code", { status: "ok", data: "1" });
      case "binance":
        check(b.type === "LIMIT" && b.timeInForce === "GTC");
        fields(b.symbol, b.side, b.price, b.quantity);
        check(b.signature && b.newClientOrderId.startsWith("x-C5MUFJUJ"));
        return accept("newClientOrderId", { orderId: 1 });
      case "bybit":
        check(b.orderType === "Limit" && b.category === "spot");
        fields(b.symbol, b.side, b.price, b.qty);
        signed("X-BAPI-SIGN");
        check(h.get("x-referer") === "bybitapinode");
        return accept("x-referer", { retCode: 0, result: { orderId: "1" } });
      case "okx":
        check(b.ordType === "limit" && b.tdMode === "cash");
        fields(b.instId, b.side, b.px, b.sz);
        signed("OK-ACCESS-SIGN");
        check(b.tag === "159881cb7207BCDE");
        return accept("tag", {
          code: "0",
          msg: "",
          data: [{ ordId: "1", sCode: "0" }],
        });
      case "bitget":
        check(b.orderType === "limit" && b.force === "gtc");
        fields(b.symbol, b.side, b.price, b.size);
        signed("ACCESS-SIGN");
        check(h.get("X-CHANNEL-API-CODE") === "hbnni");
        return accept("X-CHANNEL-API-CODE", {
          code: "00000",
          data: { orderId: "1" },
        });
    }
  };
  return {
    transport,
    verify() {
      check(count === 1 && (exchange !== "hyperliquid" || referral));
      return attribution;
    },
  };
}
