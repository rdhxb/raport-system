package rdhxb.financeservice.parser.jednostkainna;

import org.springframework.stereotype.Component;

import org.w3c.dom.Element;
import rdhxb.financeservice.dto.SprawozdanieDto.*;


import static rdhxb.financeservice.util.XmlUtils.getChild;
import static rdhxb.financeservice.util.XmlUtils.getKwota;

// Every group method returns null when its element is missing in the XML
@Component
public class RachunekZyskowIStratParser {

    // Amounts in PLN (JednostkaInna, JednostkaMala)
    public RachunekZyskowIStrat parse(Element rzis, String wariantRzis) {
        return parse(rzis, wariantRzis, false);
    }

    // wTys = true for statements in thousands of PLN (JednostkaInnaWTys), amounts are multiplied by 1000
    public RachunekZyskowIStrat parse(Element rzis, String wariantRzis, boolean wTys) {
        if (!"RZiSPor".equals(wariantRzis)) {
            return null; // RZiSKalk uses different letters - not supported yet
        }
        return new Reader(wTys).rzisPor(rzis);
    }

    // One instance per parse, so the flag is never shared between files
    private static final class Reader {
        private final boolean wTys;

        Reader(boolean wTys) {
            this.wTys = wTys;
        }

        // RZiS positions are single letters (A, B, C ...), so only direct children of RZiSPor are read
        RachunekZyskowIStrat rzisPor(Element rzis) {
            return new RachunekZyskowIStrat(
                    przychodyNetto(getChild(rzis, "A")),
                    koszty(getChild(rzis, "B")),
                    kwota(getChild(rzis, "C")),
                    pozostalePrzychody(getChild(rzis, "D")),
                    pozostaleKoszty(getChild(rzis, "E")),
                    kwota(getChild(rzis, "F")),
                    przychodyFinansowe(getChild(rzis, "G")),
                    kosztyFinansowe(getChild(rzis, "H")),
                    kwota(getChild(rzis, "I")),
                    kwota(getChild(rzis, "J")),
                    kwota(getChild(rzis, "K")),
                    kwota(getChild(rzis, "L"))
            );
        }

        private PrzychodyNetto przychodyNetto(Element e) {
            if (e == null) return null;
            return new PrzychodyNetto(kwota(e), k(e, "J"), k(e, "I"), k(e, "II"), k(e, "III"), k(e, "IV"));
        }

        private KosztyDzialalnosciOperacyjnej koszty(Element e) {
            if (e == null) return null;
            return new KosztyDzialalnosciOperacyjnej(
                    kwota(e),
                    k(e, "I"),
                    k(e, "II"),
                    k(e, "III"),
                    wTym(c(e, "IV"), "1"),
                    k(e, "V"),
                    wTym(c(e, "VI"), "1"),
                    k(e, "VII"),
                    k(e, "VIII")
            );
        }

        private PozostalePrzychodyOperacyjne pozostalePrzychody(Element e) {
            if (e == null) return null;
            return new PozostalePrzychodyOperacyjne(kwota(e), k(e, "I"), k(e, "II"), k(e, "III"), k(e, "IV"));
        }

        private PozostaleKosztyOperacyjne pozostaleKoszty(Element e) {
            if (e == null) return null;
            return new PozostaleKosztyOperacyjne(kwota(e), k(e, "I"), k(e, "II"), k(e, "III"));
        }

        private PrzychodyFinansowe przychodyFinansowe(Element e) {
            if (e == null) return null;
            Element dywidendy = c(e, "I");
            return new PrzychodyFinansowe(
                    kwota(e),
                    dywidendy == null ? null : new Dywidendy(
                            kwota(dywidendy),
                            wTym(c(dywidendy, "A"), "1"),
                            wTym(c(dywidendy, "B"), "1")
                    ),
                    wTym(c(e, "II"), "J"),
                    wTym(c(e, "III"), "J"),
                    k(e, "IV"),
                    k(e, "V")
            );
        }

        private KosztyFinansowe kosztyFinansowe(Element e) {
            if (e == null) return null;
            return new KosztyFinansowe(
                    kwota(e),
                    wTym(c(e, "I"), "J"),
                    wTym(c(e, "II"), "J"),
                    k(e, "III"),
                    k(e, "IV")
            );
        }

        // Position with its "w tym" child, e.g. wTym(G_II, "J") -> G_II + G_II_J
        private KwotaWTym wTym(Element e, String suffix) {
            if (e == null) return null;
            return new KwotaWTym(kwota(e), k(e, suffix));
        }

        // Child symbol = parent symbol + "_" + suffix, e.g. c(B, "IV") -> B_IV
        private static Element c(Element parent, String suffix) {
            return parent == null ? null : getChild(parent, parent.getLocalName() + "_" + suffix);
        }

        // Amount of the element itself, scaled when the statement is in thousands
        private Kwota kwota(Element e) {
            return getKwota(e, wTys);
        }

        private Kwota k(Element parent, String suffix) {
            return kwota(c(parent, suffix));
        }
    }
}
