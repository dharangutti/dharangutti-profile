# Run inside the existing Pages image after a build, from the repository root.
require "date"
require "yaml"
require "nokogiri"

def check(condition, message)
  abort message unless condition
end

entries = YAML.safe_load(File.read("_data/thoughts.yml")) || []
check(entries.is_a?(Array), "Expected a YAML list of Sparks")
ids = {}
entries.each_with_index do |entry, index|
  label = "Spark #{index + 1}"
  check(entry.is_a?(Hash), "#{label} needs a YAML block")
  id = entry["id"]
  check(id.is_a?(String) && id.match?(/\A[a-z][a-z0-9-]*\z/) && id != "main" && !id.start_with?("when-"),
        "#{label} needs a stable lowercase ID, e.g. t001")
  check(!ids[id], "Duplicate ID #{id}")
  ids[id] = true
  date = entry["date"]
  check(date.is_a?(String) && date.match?(/\A\d{4}-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d\z/) &&
        Date.valid_date?(*date.split.first.split("-").map(&:to_i)), "#{id} needs a valid YYYY-MM-DD HH:MM date")
  check([true, false].include?(entry["published"]), "#{id} needs published: true or published: false")
  tags = entry.fetch("tags", [])
  check(tags.is_a?(Array), "#{id} tags must be a list")
  fields = [entry["text"], *entry.slice("category", "title").values, *tags]
  check(fields.all? { |s| s.is_a?(String) && !s.strip.empty? }, "#{id} contains missing or empty text")
end

published = entries.select { |e| e["published"] }.sort_by { |e| [-e["date"].delete("- :").to_i, e["id"]] }
links = published.map { |e| "/thoughts/##{e['id']}" }
page = Nokogiri::HTML5(File.read("_site/thoughts/index.html"))
home = Nokogiri::HTML5(File.read("_site/index.html"))
feed = Nokogiri::XML(File.read("_site/thoughts/feed.xml")) { |config| config.strict.nonet }
check(!File.exist?("_site/_data/thoughts.yml"), "The source YAML must stay out of the site")
cards = home.css(".latest-thoughts a")
check(cards.map { |a| a["href"] } == links.first(3), "Incorrect homepage previews")
cards.each_with_index do |card, i|
  entry = published[i]
  check(card.at_css("h3").text == (entry["title"] || entry["category"] || "Spark"), "Incorrect card title")
  check(card.at_css("time")["datetime"] == entry["date"].tr(" ", "T") + ":00+05:30", "Incorrect card date")
  preview = card.at_css("p").text.delete_suffix("…").split.join(" ")
  check(entry["text"].strip.lines.first.split.join(" ").start_with?(preview), "Incorrect card preview")
end
check(page.css(".timeline article").map { |a| a["id"] } == published.map { |e| e["id"] }, "Incorrect timeline")
check(page.css(".empty").any? == published.empty?, "Incorrect empty state")
check(page.css("button[data-filter]").drop(1).map(&:text).sort == published.filter_map { |e| e["category"] }.uniq.sort,
      "Incorrect categories")
check(feed.xpath("//item/guid").map(&:text) == links.map { |link| "https://www.dharangutti.in#{link}" }, "Incorrect RSS")
check(page.css(".timeline script, .filters script").empty? && home.css(".latest-thoughts script").empty?, "Unsafe markup")
page.css(".timeline article").each_with_index do |article, i|
  entry = published[i]
  check(article.at_css(".permalink")["href"] == "##{entry['id']}", "Unstable permalink")
  check(article.at_css(".thought-text").text == entry["text"].strip, "Text must render literally")
end
puts "Verified Sparks (published: #{published.size}, drafts: #{entries.size - published.size})"
