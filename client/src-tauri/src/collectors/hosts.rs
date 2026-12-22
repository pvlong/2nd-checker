use std::fs;
use std::path::PathBuf;

const SUSPICIOUS_DOMAINS: &[&str] = &[
    "deviceenrollment.apple.com",
    "mdmenrollment.apple.com",
    "iprofiles.apple.com",
    "gdmf.apple.com",
    "albert.apple.com",
    "acmdm.apple.com",
    "enrollment.manage.microsoft.com",
    "enterpriseregistration.windows.net",
    "intune.microsoft.com",
    "jamfcloud.com",
    "kandji.io",
    "mosyle.com",
    "simplemdm.com",
];

#[derive(Debug, Clone)]
pub struct HostsAudit {
    pub checked: bool,
    pub status: String, // "clean" | "suspicious" | "unreadable"
    pub apple_blocked: bool,
    pub blocked_domains: Vec<String>,
    pub suspicious_entries: Vec<String>,
}

pub fn hosts_file_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
        PathBuf::from(root)
            .join("System32")
            .join("drivers")
            .join("etc")
            .join("hosts")
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from("/etc/hosts")
    }
}

pub fn audit_hosts_content(content: &str) -> HostsAudit {
    let mut blocked_domains: Vec<String> = Vec::new();
    let mut suspicious_entries: Vec<String> = Vec::new();
    let mut apple_blocked = false;

    for raw_line in content.lines() {
        let stripped = raw_line.split('#').next().unwrap_or("").trim();
        if stripped.is_empty() {
            continue;
        }
        let parts: Vec<&str> = stripped.split_whitespace().collect();
        if parts.len() < 2 {
            continue;
        }
        let ip = parts[0];
        let is_sinkhole = ip == "0.0.0.0" || ip == "127.0.0.1" || ip == "::1" || ip == "::";

        for host in &parts[1..] {
            let lower = host.to_lowercase();
            let matched = SUSPICIOUS_DOMAINS
                .iter()
                .any(|d| lower == *d || lower.ends_with(&format!(".{d}")));
            if matched && is_sinkhole {
                if lower.contains("apple.com") {
                    apple_blocked = true;
                }
                if !blocked_domains.contains(&lower) {
                    blocked_domains.push(lower);
                }
                suspicious_entries.push(stripped.to_string());
            }
        }
    }

    let status = if blocked_domains.is_empty() {
        "clean".to_string()
    } else {
        "suspicious".to_string()
    };

    HostsAudit {
        checked: true,
        status,
        apple_blocked,
        blocked_domains,
        suspicious_entries,
    }
}

pub fn inspect_system_hosts() -> HostsAudit {
    let path = hosts_file_path();
    match fs::read_to_string(&path) {
        Ok(content) => audit_hosts_content(&content),
        Err(_) => HostsAudit {
            checked: false,
            status: "unreadable".to_string(),
            apple_blocked: false,
            blocked_domains: Vec::new(),
            suspicious_entries: Vec::new(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_clean_hosts() {
        let sample = "127.0.0.1 localhost\n# 0.0.0.0 deviceenrollment.apple.com\n::1 localhost\n";
        let audit = audit_hosts_content(sample);
        assert!(audit.checked);
        assert_eq!(audit.status, "clean");
        assert!(!audit.apple_blocked);
        assert!(audit.blocked_domains.is_empty());
    }

    #[test]
    fn detects_mdm_bypass_entries() {
        let sample = "127.0.0.1 localhost\n0.0.0.0 deviceenrollment.apple.com\n127.0.0.1 mdmenrollment.apple.com\n";
        let audit = audit_hosts_content(sample);
        assert!(audit.checked);
        assert_eq!(audit.status, "suspicious");
        assert!(audit.apple_blocked);
        assert_eq!(audit.blocked_domains.len(), 2);
    }
}
