import java.awt.Color;
import java.awt.Font;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Arc2D;
import java.awt.geom.Ellipse2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/** Draws web/share.png with no external assets. Run: java tools/MakeShare.java */
public final class MakeShare {
  private MakeShare() {}

  public static void main(String[] args) throws Exception {
    int width = 1200;
    int height = 630;
    BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = image.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);

    g.setPaint(new GradientPaint(0, 0, new Color(0x0D4B40), width, height, new Color(0x072A24)));
    g.fillRect(0, 0, width, height);

    g.setColor(new Color(0xC58A4F, true));
    g.setComposite(java.awt.AlphaComposite.SrcOver);
    g.setPaint(new Color(0x146B5C));
    g.fill(new Ellipse2D.Double(780, -190, 620, 620));
    g.setPaint(new Color(0x0B3F37));
    g.fill(new Ellipse2D.Double(900, 300, 460, 460));

    g.setColor(new Color(0xF5F2EA));
    g.setStroke(new java.awt.BasicStroke(14f, java.awt.BasicStroke.CAP_ROUND, java.awt.BasicStroke.JOIN_ROUND));
    g.draw(new Arc2D.Double(96, 96, 148, 148, 40, 290, Arc2D.OPEN));
    g.setColor(new Color(0xE2B27A));
    g.fill(new Ellipse2D.Double(206, 154, 28, 28));

    g.setColor(new Color(0xF5F2EA));
    g.setFont(new Font("Serif", Font.BOLD, 94));
    g.drawString("CURA", 96, 350);

    g.setFont(new Font("SansSerif", Font.PLAIN, 44));
    g.drawString("A quiet safety net", 96, 418);
    g.drawString("for living on your own.", 96, 474);

    g.setFont(new Font("SansSerif", Font.PLAIN, 22));
    g.setColor(new Color(219, 236, 228));
    g.drawString("Routine check-ins  ·  On-device sound  ·  Two contacts", 96, 544);

    g.setColor(new Color(255, 253, 248, 235));
    g.fill(new RoundRectangle2D.Double(740, 172, 360, 310, 28, 28));
    g.setColor(new Color(20, 35, 31));
    g.setFont(new Font("SansSerif", Font.BOLD, 20));
    g.drawString("CURA CHECK-IN", 772, 222);
    g.setFont(new Font("Serif", Font.BOLD, 40));
    g.drawString("Hi, Ada.", 772, 278);
    g.setFont(new Font("SansSerif", Font.PLAIN, 18));
    g.setColor(new Color(94, 108, 101));
    g.drawString("How are you doing?", 772, 310);
    g.setColor(new Color(15, 92, 78));
    g.fill(new RoundRectangle2D.Double(772, 348, 296, 52, 12, 12));
    g.setColor(new Color(250, 248, 241));
    g.setFont(new Font("SansSerif", Font.BOLD, 18));
    g.drawString("I'm doing okay", 852, 381);
    g.setColor(new Color(171, 66, 44));
    g.setFont(new Font("SansSerif", Font.PLAIN, 16));
    g.drawString("CURA is not an emergency service", 772, 444);

    g.setColor(new Color(245, 242, 234, 60));
    g.fill(new Ellipse2D.Double(560, 420, 620, 620));

    g.dispose();
    File target = new File("web/share.png");
    ImageIO.write(image, "png", target);
    System.out.println("Wrote " + target.getPath());
  }
}
