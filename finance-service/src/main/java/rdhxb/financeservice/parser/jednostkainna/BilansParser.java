package rdhxb.financeservice.parser.jednostkainna;

import org.springframework.stereotype.Component;
import org.w3c.dom.Element;
import rdhxb.financeservice.dto.SprawozdanieDto.*;

import static rdhxb.financeservice.util.XmlUtils.getChild;
import static rdhxb.financeservice.util.XmlUtils.getKwota;

// Every group method returns null when its element is missing in the XML
@Component
public class BilansParser {

    public Bilans parse(Element bilans) {
        return parse(bilans, false);
    }

    // wTys = true for statements in thousands of PLN (JednostkaInnaWTys), amounts are multiplied by 1000
    public Bilans parse(Element bilans, boolean wTys){
        return new Reader(wTys).bilans(bilans);
    }

    private static final class Reader{
        private final boolean wTys;

        public Reader(boolean wTys) {
            this.wTys = wTys;
        }

        Bilans bilans(Element bilans){
            if (bilans == null) {
                return null;
            }
            return new Bilans(
                    aktywa(getChild(bilans, "Aktywa")),
                    pasywa(getChild(bilans, "Pasywa"))
            );
        }


        // ===================== Aktywa =====================

        private Aktywa aktywa(Element e) {
            if (e == null) return null;
            return new Aktywa(
                    kwota(e),
                    aktywaTrwale(c(e, "A")),
                    aktywaObrotowe(c(e, "B")),
                    k(e, "C"),
                    k(e, "D")
            );
        }
        private AktywaTrwale aktywaTrwale(Element e) {
            if (e == null) return null;
            return new AktywaTrwale(
                    kwota(e),
                    wartosciNiematerialne(c(e, "I")),
                    rzeczoweAktywaTrwale(c(e, "II")),
                    naleznosciDlugoterminowe(c(e, "III")),
                    inwestycjeDlugoterminowe(c(e, "IV")),
                    dlugoterminoweRozliczenia(c(e, "V"))
            );
        }

        private WartosciNiematerialneIPrawne wartosciNiematerialne(Element e) {
            if (e == null) return null;
            return new WartosciNiematerialneIPrawne(kwota(e), k(e, "1"), k(e, "2"), k(e, "3"), k(e, "4"));
        }

        private RzeczoweAktywaTrwale rzeczoweAktywaTrwale(Element e) {
            if (e == null) return null;
            return new RzeczoweAktywaTrwale(kwota(e), srodkiTrwale(c(e, "1")), k(e, "2"), k(e, "3"));
        }

        private SrodkiTrwale srodkiTrwale(Element e) {
            if (e == null) return null;
            return new SrodkiTrwale(kwota(e), k(e, "A"), k(e, "B"), k(e, "C"), k(e, "D"), k(e, "E"));
        }

        private NaleznosciDlugoterminowe naleznosciDlugoterminowe(Element e) {
            if (e == null) return null;
            return new NaleznosciDlugoterminowe(kwota(e), k(e, "1"), k(e, "2"), k(e, "3"));
        }

        private InwestycjeDlugoterminowe inwestycjeDlugoterminowe(Element e) {
            if (e == null) return null;
            return new InwestycjeDlugoterminowe(
                    kwota(e),
                    k(e, "1"),
                    k(e, "2"),
                    dlugoterminoweAktywaFinansowe(c(e, "3")),
                    k(e, "4")
            );
        }

        private DlugoterminoweAktywaFinansowe dlugoterminoweAktywaFinansowe(Element e) {
            if (e == null) return null;
            return new DlugoterminoweAktywaFinansowe(
                    kwota(e),
                    aktywaFinansowe(c(e, "A")),
                    aktywaFinansowe(c(e, "B")),
                    aktywaFinansowe(c(e, "C"))
            );
        }

        private DlugoterminoweRozliczeniaMiedzyokresowe dlugoterminoweRozliczenia(Element e) {
            if (e == null) return null;
            return new DlugoterminoweRozliczeniaMiedzyokresowe(kwota(e), k(e, "1"), k(e, "2"));
        }

        private AktywaObrotowe aktywaObrotowe(Element e) {
            if (e == null) return null;
            return new AktywaObrotowe(
                    kwota(e),
                    zapasy(c(e, "I")),
                    naleznosciKrotkoterminowe(c(e, "II")),
                    inwestycjeKrotkoterminowe(c(e, "III")),
                    k(e, "IV")
            );
        }

        private Zapasy zapasy(Element e) {
            if (e == null) return null;
            return new Zapasy(kwota(e), k(e, "1"), k(e, "2"), k(e, "3"), k(e, "4"), k(e, "5"));
        }

        private NaleznosciKrotkoterminowe naleznosciKrotkoterminowe(Element e) {
            if (e == null) return null;
            return new NaleznosciKrotkoterminowe(
                    kwota(e),
                    rozrachunki(c(e, "1")),
                    rozrachunki(c(e, "2")),
                    naleznosciOdPozostalych(c(e, "3"))
            );
        }

        private NaleznosciOdPozostalychJednostek naleznosciOdPozostalych(Element e) {
            if (e == null) return null;
            return new NaleznosciOdPozostalychJednostek(
                    kwota(e),
                    wgTerminu(c(e, "A")),
                    k(e, "B"),
                    k(e, "C"),
                    k(e, "D")
            );
        }

        private InwestycjeKrotkoterminowe inwestycjeKrotkoterminowe(Element e) {
            if (e == null) return null;
            return new InwestycjeKrotkoterminowe(kwota(e), krotkoterminoweAktywaFinansowe(c(e, "1")), k(e, "2"));
        }

        private KrotkoterminoweAktywaFinansowe krotkoterminoweAktywaFinansowe(Element e) {
            if (e == null) return null;
            return new KrotkoterminoweAktywaFinansowe(
                    kwota(e),
                    aktywaFinansowe(c(e, "A")),
                    aktywaFinansowe(c(e, "B")),
                    srodkiPieniezne(c(e, "C"))
            );
        }

        private SrodkiPieniezne srodkiPieniezne(Element e) {
            if (e == null) return null;
            return new SrodkiPieniezne(kwota(e), k(e, "1"), k(e, "2"), k(e, "3"));
        }

        // ===================== Pasywa =====================

        private Pasywa pasywa(Element e) {
            if (e == null) return null;
            return new Pasywa(kwota(e), kapitalWlasny(c(e, "A")), zobowiazaniaIRezerwy(c(e, "B")));
        }

        private KapitalWlasny kapitalWlasny(Element e) {
            if (e == null) return null;
            Element zapasowy = c(e, "II");
            Element zAktualizacji = c(e, "III");
            Element rezerwowe = c(e, "IV");
            return new KapitalWlasny(
                    kwota(e),
                    k(e, "I"),
                    zapasowy == null ? null : new KapitalZapasowy(kwota(zapasowy), k(zapasowy, "1")),
                    zAktualizacji == null ? null : new KapitalZAktualizacjiWyceny(kwota(zAktualizacji), k(zAktualizacji, "1")),
                    rezerwowe == null ? null : new PozostaleKapitalyRezerwowe(kwota(rezerwowe), k(rezerwowe, "1"), k(rezerwowe, "2")),
                    k(e, "V"),
                    k(e, "VI"),
                    k(e, "VII")
            );
        }

        private ZobowiazaniaIRezerwy zobowiazaniaIRezerwy(Element e) {
            if (e == null) return null;
            return new ZobowiazaniaIRezerwy(
                    kwota(e),
                    rezerwy(c(e, "I")),
                    zobowiazaniaDlugoterminowe(c(e, "II")),
                    zobowiazaniaKrotkoterminowe(c(e, "III")),
                    bierneRozliczenia(c(e, "IV"))
            );
        }

        private Rezerwy rezerwy(Element e) {
            if (e == null) return null;
            return new Rezerwy(kwota(e), k(e, "1"), dlugoIKrotko(c(e, "2")), dlugoIKrotko(c(e, "3")));
        }

        private ZobowiazaniaDlugoterminowe zobowiazaniaDlugoterminowe(Element e) {
            if (e == null) return null;
            Element pozostale = c(e, "3");
            return new ZobowiazaniaDlugoterminowe(
                    kwota(e),
                    k(e, "1"),
                    k(e, "2"),
                    pozostale == null ? null : new ZobowiazaniaDlugoterminoweWobecPozostalych(
                            kwota(pozostale),
                            k(pozostale, "A"),
                            k(pozostale, "B"),
                            k(pozostale, "C"),
                            k(pozostale, "D"),
                            k(pozostale, "E")
                    )
            );
        }

        private ZobowiazaniaKrotkoterminowe zobowiazaniaKrotkoterminowe(Element e) {
            if (e == null) return null;
            return new ZobowiazaniaKrotkoterminowe(
                    kwota(e),
                    rozrachunki(c(e, "1")),
                    rozrachunki(c(e, "2")),
                    zobowiazaniaKrotkoterminoweWobecPozostalych(c(e, "3")),
                    k(e, "4")
            );
        }

        private ZobowiazaniaKrotkoterminoweWobecPozostalych zobowiazaniaKrotkoterminoweWobecPozostalych(Element e) {
            if (e == null) return null;
            return new ZobowiazaniaKrotkoterminoweWobecPozostalych(
                    kwota(e),
                    k(e, "A"),
                    k(e, "B"),
                    k(e, "C"),
                    wgTerminu(c(e, "D")),
                    k(e, "E"),
                    k(e, "F"),
                    k(e, "G"),
                    k(e, "H"),
                    k(e, "I")
            );
        }

        private BierneRozliczeniaMiedzyokresowe bierneRozliczenia(Element e) {
            if (e == null) return null;
            return new BierneRozliczeniaMiedzyokresowe(kwota(e), k(e, "1"), dlugoIKrotko(c(e, "2")));
        }

        // ===================== Shared shapes =====================

        private AktywaFinansowe aktywaFinansowe(Element e) {
            if (e == null) return null;
            return new AktywaFinansowe(kwota(e), k(e, "1"), k(e, "2"), k(e, "3"), k(e, "4"));
        }

        private RozrachunkiZJednostka rozrachunki(Element e) {
            if (e == null) return null;
            return new RozrachunkiZJednostka(kwota(e), wgTerminu(c(e, "A")), k(e, "B"));
        }

        private WgTerminu wgTerminu(Element e) {
            if (e == null) return null;
            return new WgTerminu(kwota(e), k(e, "1"), k(e, "2"));
        }

        private DlugoIKrotkoterminowe dlugoIKrotko(Element e) {
            if (e == null) return null;
            return new DlugoIKrotkoterminowe(kwota(e), k(e, "1"), k(e, "2"));
        }

        // Child symbol = parent symbol + "_" + suffix, e.g. c(Aktywa_B, "II") -> Aktywa_B_II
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
